use shakmaty::{fen::Fen, CastlingMode, Chess};
use shakmaty_syzygy::{
    filesystem::{Filesystem, RandomAccessFile, ReadHint},
    Tablebase, Wdl,
};
use std::{
    io::{self, Read},
    path::{Path, PathBuf},
    sync::{Arc, LazyLock},
};

const FILES: &[(&str, &[u8])] = include!("target/tables.rs");

struct Embedded;
struct File(&'static [u8]);

fn data(path: &Path) -> io::Result<&'static [u8]> {
    FILES
        .iter()
        .find(|(name, _)| Path::new(name) == path)
        .map(|(_, bytes)| *bytes)
        .ok_or_else(|| io::ErrorKind::NotFound.into())
}

impl Filesystem for Embedded {
    fn regular_file_size(&self, path: &Path) -> io::Result<u64> {
        Ok(data(path)?.len() as u64)
    }

    fn read_dir(&self, _: &Path) -> io::Result<Vec<PathBuf>> {
        Ok(FILES.iter().map(|(name, _)| PathBuf::from(name)).collect())
    }

    fn open(&self, path: &Path) -> io::Result<Box<dyn RandomAccessFile>> {
        Ok(Box::new(File(data(path)?)))
    }
}

impl RandomAccessFile for File {
    fn read_at(&self, buf: &mut [u8], offset: u64, _: ReadHint) -> io::Result<usize> {
        self.0.get(offset as usize..).unwrap_or_default().read(buf)
    }
}

static TABLES: LazyLock<Tablebase<Chess>> = LazyLock::new(|| {
    let mut tables = Tablebase::with_filesystem(Arc::new(Embedded));
    tables.add_directory(".").unwrap();
    tables
});

#[no_mangle]
pub static mut FEN: [u8; 128] = [0; 128];

fn lookup(bytes: &[u8]) -> Option<Wdl> {
    let fen = Fen::from_ascii(bytes).ok()?;
    let pos = fen.into_position(CastlingMode::Standard).ok()?;
    TABLES.probe_wdl_after_zeroing(&pos).ok()
}

#[no_mangle]
pub extern "C" fn probe(len: usize) -> i32 {
    // The single-threaded browser caller fills this buffer before each call.
    let input = unsafe { FEN };
    match input.get(..len).and_then(lookup) {
        Some(Wdl::Win) => 1,
        Some(Wdl::Loss) => -1,
        Some(_) => 0,
        None => 2,
    }
}
