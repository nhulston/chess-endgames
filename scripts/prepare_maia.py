"""Run with uv run --with onnx scripts/prepare_maia.py to rebuild the browser model."""
import hashlib
from pathlib import Path
from urllib.request import urlopen

import onnx
from onnx import helper, TensorProto

SOURCE = "https://huggingface.co/bqrio/maia3-onnx/resolve/923df9a2e9396b54a09b168bb858ebbd5e5b76bc"
DIGEST = "02944645ab2454f628aa814887e5d4bdcd1b4f58b1aed6cfdbd1bbfbc55b7e4a"


def prepare():
    name = "maia3-5m.fp32.onnx"
    with urlopen(f"{SOURCE}/{name}") as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError("Unexpected model checksum")
    model = onnx.load_from_string(data)
    graph = model.graph
    concat = next(n for n in graph.node if n.name == "/model/Concat_2")
    # Replace 256 scalar promotion sums with a broadcast [batch,8,8,1] + [batch,1,8,4].
    # The original 257-way concat exceeds Chrome's WGSL nesting limit.
    for key, values in {
        "start": [48, 56], "end": [56, 64], "axes": [1, 2],
        "base_shape": [-1, 8, 8, 1], "bias_shape": [-1, 1, 8, 4], "flat": [-1, 256],
    }.items():
        graph.initializer.append(helper.make_tensor(key, TensorProto.INT64, [len(values)], values))
    nodes = list(graph.node)
    i = nodes.index(concat)
    nodes[i:i+1] = [
        helper.make_node("Slice", ["/model/Div_2_output_0", "start", "end", "axes"], ["squares"]),
        helper.make_node("Reshape", ["squares", "base_shape"], ["base"]),
        helper.make_node("Reshape", ["/model/Mul_6_output_0", "bias_shape"], ["bias"]),
        helper.make_node("Add", ["base", "bias"], ["sums"]),
        helper.make_node("Reshape", ["sums", "flat"], ["promotions"]),
        helper.make_node("Concat", [concat.input[0], "promotions"], list(concat.output), axis=1),
    ]
    # MatMul keeps the attention projections on the GPU.
    for i in reversed(range(len(nodes))):
        op = nodes[i]
        if op.op_type != "Einsum":
            continue
        perm = {b"bhi,oi->bho": [1, 0], b"bid,bjd->bij": [0, 2, 1]}[op.attribute[0].s]
        transposed = op.name + "_T"
        nodes[i:i+1] = [
            helper.make_node("Transpose", [op.input[1]], [transposed], perm=perm),
            helper.make_node("MatMul", [op.input[0], transposed], list(op.output)),
        ]
    needed = {"logits_move"}
    kept = []
    for node in reversed(nodes):
        if needed.intersection(node.output):
            kept.append(node)
            needed.update(node.input)
    del graph.node[:]
    graph.node.extend(reversed(kept))
    for group in [graph.initializer, graph.output, graph.value_info]:
        items = [item for item in group if item.name in needed]
        del group[:]
        group.extend(items)
    onnx.checker.check_model(model)
    Path("public").mkdir(exist_ok=True)
    onnx.save(model, Path("public") / name)


prepare()
