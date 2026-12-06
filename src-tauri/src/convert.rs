//! Bringing PDFs and slides into a note. A PDF is read as it is; slides (PowerPoint, OpenDocument) are first turned into a
//! PDF by LibreOffice, if it is installed, so that every page can then be drawn as a picture the same way.
//! The bytes go back to the page as a raw response, not as text.

use std::{fs, io, path::{Path, PathBuf}, process::{Command, Stdio}, thread, time::{Duration, Instant}};
use tauri::ipc::Response;

const MAX_SOURCE: u64 = 300 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(240);
const SLIDES: &[&str] = &["pptx", "ppt", "pps", "ppsx", "odp"];

fn bad(msg: impl Into<String>) -> io::Error { io::Error::new(io::ErrorKind::InvalidInput, msg.into()) }

fn extension(path: &Path) -> String { path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default() }

/// `file:///…` for a folder, as LibreOffice wants its profile location.
fn file_url(path: &Path) -> String {
    let p = path.to_string_lossy().replace('\\', "/");
    if p.starts_with('/') { format!("file://{p}") } else { format!("file:///{p}") }
}

/// Where LibreOffice might be, most likely first.
fn candidates() -> Vec<PathBuf> {
    let mut c: Vec<PathBuf> = vec!["soffice".into(), "libreoffice".into()];
    c.push("/usr/bin/soffice".into());
    c.push("/Applications/LibreOffice.app/Contents/MacOS/soffice".into());
    c.push(r"C:\Program Files\LibreOffice\program\soffice.exe".into());
    c.push(r"C:\Program Files (x86)\LibreOffice\program\soffice.exe".into());
    c
}

const MISSING: &str = "Importing slides needs LibreOffice (free, libreoffice.org). Install it, or export the slides to PDF and import that.";

fn convert(source: &Path) -> io::Result<Vec<u8>> {
    if !SLIDES.contains(&extension(source).as_str()) { return Err(bad("that is not a slide file")); }
    let size = fs::metadata(source)?.len();
    if size > MAX_SOURCE { return Err(bad("that file is too large")); }
    let work = std::env::temp_dir().join(format!("vega-convert-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
    let (out, profile) = (work.join("out"), work.join("profile"));
    fs::create_dir_all(&out)?;
    fs::create_dir_all(&profile)?;
    let result = run(source, &out, &profile);
    let _ = fs::remove_dir_all(&work);
    result
}

fn run(source: &Path, out: &Path, profile: &Path) -> io::Result<Vec<u8>> {
    let mut child = None;
    for exe in candidates() {
        // A private profile, so this does not clash with a LibreOffice the person has open.
        match Command::new(&exe).arg(format!("-env:UserInstallation={}", file_url(profile))).args(["--headless", "--convert-to", "pdf", "--outdir"]).arg(out).arg(source)
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() {
            Ok(c) => { child = Some(c); break; }
            Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
            Err(e) => return Err(e),
        }
    }
    let mut child = child.ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, MISSING))?;
    let started = Instant::now();
    loop {
        if child.try_wait()?.is_some() { break; }
        if started.elapsed() > TIMEOUT { let _ = child.kill(); let _ = child.wait(); return Err(bad("converting the slides took too long")); }
        thread::sleep(Duration::from_millis(150));
    }
    let stem = source.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let pdf = out.join(format!("{stem}.pdf"));
    fs::read(&pdf).map_err(|_| bad("LibreOffice could not convert that file"))
}

fn read_pdf(source: &Path) -> io::Result<Vec<u8>> {
    if extension(source) != "pdf" { return Err(bad("that is not a PDF")); }
    if fs::metadata(source)?.len() > MAX_SOURCE { return Err(bad("that file is too large")); }
    fs::read(source)
}

/// A PDF's bytes.
#[tauri::command]
pub async fn read_pdf_file(path: String) -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || read_pdf(Path::new(&path)).map(Response::new).map_err(|e| e.to_string())).await.map_err(|e| e.to_string())?
}

/// Slides turned into a PDF, as bytes. Takes a while, so it does not hold up the window.
#[tauri::command]
pub async fn slides_to_pdf(path: String) -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || convert(Path::new(&path)).map(Response::new).map_err(|e| e.to_string())).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_what_it_can_take() {
        assert_eq!(extension(Path::new("a/Deck.PPTX")), "pptx");
        assert!(read_pdf(Path::new("notes.txt")).is_err());
        assert!(convert(Path::new("notes.pdf")).is_err());
    }

    /// Runs for real where LibreOffice is installed (skipped elsewhere): a one-slide deck comes back as a PDF.
    #[test]
    fn converts_slides_when_libreoffice_is_installed() {
        if !candidates().iter().any(|c| Command::new(c).arg("--version").stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok()) { return; }
        let deck = std::env::temp_dir().join(format!("vega-test-{}-deck.fodp", std::process::id()));
        // a flat OpenDocument slide file is the smallest deck there is
        fs::write(&deck, r#"<?xml version="1.0" encoding="UTF-8"?><office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2" office:mimetype="application/vnd.oasis.opendocument.presentation"><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="pm1"/></office:master-styles><office:body><office:presentation><draw:page draw:name="p1" draw:master-page-name="Default"/></office:presentation></office:body></office:document>"#).unwrap();
        // the extension has to be one of the slide kinds
        let odp = deck.with_extension("odp");
        fs::rename(&deck, &odp).unwrap();
        let pdf = convert(&odp);
        let _ = fs::remove_file(&odp);
        assert!(pdf.unwrap().starts_with(b"%PDF"));
    }

    #[test]
    fn writes_the_profile_location_as_a_url() {
        assert_eq!(file_url(Path::new("/tmp/x y/profile")), "file:///tmp/x y/profile");
        assert_eq!(file_url(Path::new(r"C:\Users\me\profile")), "file:///C:/Users/me/profile");
    }
}
