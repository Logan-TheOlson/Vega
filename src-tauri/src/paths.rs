//! The checks for paths that come from outside the code (the app's own writes, a drive's file names, a module's
//! requests). They are deliberately different, each for what it guards; this table is the one place to see how:
//!
//! | check        | for                           | dot-names | trailing `/` | `\` or `a//b` | `.`/`..` as a name |
//! |--------------|-------------------------------|-----------|---------------|---------------|--------------------|
//! | `valid_rel`  | the app writing the workspace | refused   | allowed (folder) | refused    | refused            |
//! | `valid_name` | one folder or file name       | refused   | refused       | refused       | refused            |
//! | `safe_path`  | names a drive says it holds   | allowed   | refused       | refused       | refused            |
//! | `clean`      | a module's own files          | allowed   | n/a           | by platform   | refused            |
//!
//! `src/lib/fixtures/paths.json` holds a table of cases that the tests below check every check against. The same file
//! checks `safeName` in TypeScript, so a folder name it makes is always one `valid_name` accepts.

use std::path::{Component, Path, PathBuf};

/// A relative path made of plain, visible names. A trailing "/" marks an empty folder. Dot-names are refused (the app
/// keeps its own hidden entries in the workspace).
pub(crate) fn valid_rel(path: &str) -> bool {
    let p = path.strip_suffix('/').unwrap_or(path);
    !p.is_empty() && p.len() <= 1000 && !path.contains('\\') && !path.contains('\0')
        && p.split('/').all(|c| !c.is_empty() && c != "." && c != ".." && !c.starts_with('.'))
}

/// One plain folder or file name (no slashes, not hidden).
pub(crate) fn valid_name(name: &str) -> bool { valid_rel(name) && !name.contains('/') }

/// A path that stays inside the workspace. The drive's names are not trusted. Deliberately allows dot-folders (unlike
/// `valid_rel`): the synced workspace may hold hidden entries such as each subject's `.images`.
pub(crate) fn safe_path(p: &str) -> bool {
    !p.is_empty() && !p.contains('\\') && p.split('/').all(|c| !c.is_empty() && c != "." && c != ".." && !c.contains('\0'))
}

/// A relative path with plain names only (no `..`, no root). Checks path components, not text like `valid_rel`;
/// hidden names are allowed here since module files are the module's own.
pub(crate) fn clean(rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    if p.components().any(|c| !matches!(c, Component::Normal(_))) { return Err("That path is not allowed.".into()); }
    Ok(p.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn fixture() -> Value { serde_json::from_str(include_str!("../../src/lib/fixtures/paths.json")).unwrap() }

    #[test]
    fn every_check_answers_as_the_shared_table_says() {
        for c in fixture()["cases"].as_array().unwrap() {
            let path = c["path"].as_str().unwrap();
            assert_eq!(valid_rel(path), c["valid_rel"].as_bool().unwrap(), "valid_rel {path:?}");
            assert_eq!(safe_path(path), c["safe_path"].as_bool().unwrap(), "safe_path {path:?}");
            // (`\` is an ordinary character in a Unix path, so `clean` is only held to the table where it is a separator)
            if cfg!(unix) && path.contains('\\') { continue; }
            assert_eq!(clean(path).is_ok(), c["clean"].as_bool().unwrap(), "clean {path:?}");
        }
    }

    #[test]
    fn a_folder_name_the_app_makes_is_always_accepted() {
        for c in fixture()["safeNames"].as_array().unwrap() {
            let safe = c["safe"].as_str().unwrap();
            assert!(valid_name(safe), "{safe:?}");
        }
    }

    #[test]
    fn a_name_is_one_plain_part() {
        assert!(valid_name("Math") && !valid_name("a/b") && !valid_name(".x") && !valid_name(""));
    }
}
