use anansi_core::forge::{SourceFile, validate_package_files, validate_package_path};

#[test]
fn review_rejects_windows_reserved_device_names() {
    for path in ["CON.txt", "aux.js", "NUL.html", "COM1.md", "LPT9.css", "con/assets.js"] {
        assert!(validate_package_path(path).is_err(), "accepted Windows-reserved path: {path}");
    }
}

#[test]
fn review_rejects_file_directory_prefix_collisions() {
    let file = |path: &str| SourceFile { path: path.to_string(), content: "text".to_string() };
    let files = vec![file("index.html"), file("README.md"), file("assets.js"), file("assets.js/app.js")];
    assert!(validate_package_files(&files).is_err(), "a path cannot be both a file and a parent directory");
}
