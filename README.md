# QReve: public website

This is the browser edition, with a **Download local version** link in the header.
That link downloads the full Python/Qiskit edition in `downloads/`.

Upload the contents of this ZIP (not the ZIP itself) to a public GitHub repository.
Keep `index.html` at the repository root and keep the `downloads` folder.
In Settings > Pages choose Deploy from a branch, main, /(root), then Save.
Wait for the Pages deployment to succeed and use the URL GitHub displays.
No public URL is created by building this archive.

Core teaching simulations run in the visitor's browser. GitHub Pages does not
run Python: the optional Aer/fake-backend controls require the local edition.
For local installation, extract the downloaded package and read its README.md.
Python and dependencies are downloaded separately, not bundled into this site.

No lecture PDFs, slides, notebooks, virtual environments or private workspace
files are included.

Official Pages setup:
https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## License

Copyright (c) 2026 Ning Ma and Heng Li.

- Code (HTML, CSS, JavaScript, Python, tests and build scripts) is licensed
  under the [MIT License](LICENSE).
- Teaching content (explanations, tasks, example descriptions, images and
  guides such as WEB-GUIDE.md and LOCAL-SETUP.md) is licensed under
  [CC BY 4.0](LICENSE-CC-BY-4.0). This includes lesson text embedded in
  JavaScript files.
- Third-party materials retain their own licenses. The KaTeX files
  `katex-local.js` and `katex-local.css` retain their MIT notices.

Attribution example: QReve by Ning Ma and Heng Li, https://mooselab.github.io/qreve/, CC BY 4.0
