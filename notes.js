/* Personal notes and offline exports. No network or Python backend is involved. */
"use strict";
const Notes = (() => {
  const STORAGE_KEY = "qreve.notes.v1";
  const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const formats = {md:"Markdown (.md)", docx:"Word (.docx)", pdf:"PDF (print / save as PDF)", txt:"Plain text (.txt)"};
  const encoder = new TextEncoder();
  function normalize(note = {}) {
    return {title: String(note.title ?? "").replace(/[\r\n]+/g, " "),
      body: String(note.body ?? "").replace(/\r\n?/g, "\n")};
  }
  function filename(note, extension) {
    const title = normalize(note).title.trim().normalize("NFC")
      .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "-").replace(/\s+/g, "-").slice(0, 80).replace(/[. -]+$/g, "");
    return "qreve-" + (title || "notes") + "." + extension;
  }
  function escapeText(text) {
    return String(text).replace(/[&<>"']/g, ch => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;"}[ch]));
  }
  function xmlText(text) {
    return escapeText(Array.from(String(text), ch => {
      const n = ch.codePointAt(0);
      return n === 9 || n === 10 || n === 13 || (n >= 32 && n <= 0xd7ff) ||
        (n >= 0xe000 && n <= 0xfffd) || (n >= 0x10000 && n <= 0x10ffff) ? ch : "\ufffd";
    }).join(""));
  }
  function markdown(note) {
    const {title, body} = normalize(note);
    return (title.trim() ? "# " + title.trim() + "\n\n" : "") + body + (body.endsWith("\n") ? "" : "\n");
  }
  function plainText(note) {
    const {title, body} = normalize(note);
    return (title.trim() ? title.trim() + "\n\n" : "") + body;
  }
  function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function concat(parts) {
    const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) { output.set(part, offset); offset += part.length; }
    return output;
  }
  // OOXML is a ZIP container. Stored entries avoid a large compression dependency.
  function zip(files) {
    const local = [], central = [];
    let offset = 0;
    for (const [name, text] of Object.entries(files)) {
      const nameBytes = encoder.encode(name), bytes = encoder.encode(text), crc = crc32(bytes);
      const header = new Uint8Array(30), h = new DataView(header.buffer);
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
      h.setUint16(12, 33, true); h.setUint32(14, crc, true);
      h.setUint32(18, bytes.length, true); h.setUint32(22, bytes.length, true); h.setUint16(26, nameBytes.length, true);
      local.push(header, nameBytes, bytes);
      const directory = new Uint8Array(46), d = new DataView(directory.buffer);
      d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true);
      d.setUint16(8, 0x800, true); d.setUint16(14, 33, true); d.setUint32(16, crc, true);
      d.setUint32(20, bytes.length, true); d.setUint32(24, bytes.length, true);
      d.setUint16(28, nameBytes.length, true); d.setUint32(42, offset, true);
      central.push(directory, nameBytes); offset += header.length + nameBytes.length + bytes.length;
    }
    const directory = concat(central), end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, Object.keys(files).length, true);
    e.setUint16(10, Object.keys(files).length, true); e.setUint32(12, directory.length, true); e.setUint32(16, offset, true);
    return concat([...local, directory, end]);
  }
  function docxFiles(note) {
    const {title, body} = normalize(note);
    const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const runs = text => text.split("\t").map(part => '<w:r><w:t xml:space="preserve">' + xmlText(part) + '</w:t></w:r>').join('<w:r><w:tab/></w:r>');
    const paragraph = (text, style = "Normal") => '<w:p><w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' + runs(text) + '</w:p>';
    return {
      "[Content_Types].xml": declaration + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
      "_rels/.rels": declaration + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      "word/_rels/document.xml.rels": declaration + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      "word/document.xml": declaration + '<w:document xmlns:w="' + ns + '"><w:body>' +
        (title.trim() ? paragraph(title.trim(), "Title") : "") + body.split("\n").map(line => paragraph(line)).join("") +
        '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>',
      "word/styles.xml": declaration + '<w:styles xmlns:w="' + ns + '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Songti SC"/><w:sz w:val="24"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/><w:widowControl/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style></w:styles>'
    };
  }
  function docx(note) { return zip(docxFiles(note)); }
  function printDocument(note) {
    const {title, body} = normalize(note);
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + escapeText(title.trim() || "QReve notes") + '</title>' +
      '<meta name="referrer" content="no-referrer"><style>@page{size:letter;margin:1in}*{box-sizing:border-box}body{margin:0;background:#fff;color:#111;font:12pt/1.4 "Times New Roman",serif}h1{font-size:18pt;line-height:1.2;margin:0 0 18pt;break-after:avoid;overflow-wrap:anywhere}p{white-space:pre-wrap;overflow-wrap:anywhere;orphans:3;widows:3;margin:0 0 6pt;min-height:1.4em}</style></head><body>' +
      (title.trim() ? '<h1 dir="auto">' + escapeText(title.trim()) + '</h1>' : '') +
      body.split("\n").map(line => '<p dir="auto">' + (line ? escapeText(line) : '<br>') + '</p>').join("") + '</body></html>';
  }
  function exportFile(note, format) {
    if (!["md", "docx", "txt"].includes(format)) throw Error("Choose Markdown, Word or plain text for a direct download. PDF uses the print dialog.");
    return {name: filename(note, format), type: format === "docx" ? DOCX_TYPE : format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
      data: format === "docx" ? docx(note) : format === "md" ? markdown(note) : plainText(note)};
  }
  function init({root, evidence}) {
    root.innerHTML = '<div class="notes-heading"><div><div class="eyebrow red">Your notebook</div><h2>Take notes</h2><p>Write questions, explanations, or anything you want to remember.</p></div><span class="notes-private">Stored on this device</span></div>' +
      '<label class="notes-label" for="notes-title">Title <span>(optional)</span></label><input id="notes-title" maxlength="160" placeholder="My quantum notes" autocomplete="off">' +
      '<label class="notes-label" for="notes-body">Your notes</label><textarea id="notes-body" maxlength="200000" placeholder="Start writing here..." aria-describedby="notes-draft-status notes-count"></textarea>' +
      '<div class="notes-meta"><output id="notes-draft-status" role="status"></output><span id="notes-count"></span></div>' +
      '<div id="notes-conflict" hidden><button id="notes-reload" type="button">Load other draft</button> <button id="notes-keep" type="button">Keep this draft instead</button></div>' +
      '<div class="notes-actions"><button id="notes-insert" type="button">Insert current experiment</button><div class="notes-save-controls"><label for="notes-format">Save as<select id="notes-format">' +
      Object.entries(formats).map(([key, label]) => '<option value="' + key + '">' + label + '</option>').join("") +
      '</select></label><button id="notes-save" class="primary" type="button">Save to device</button></div></div>' +
      '<p id="notes-format-help"></p><output id="notes-export-status" role="status"></output>' +
      '<p class="notes-privacy">Nothing is uploaded. A browser draft is not a backup: download a file to keep your notes. Export preserves your text and line breaks; Markdown syntax is not converted into rich formatting.</p>';
    const by = id => root.querySelector("#" + id);
    const title = by("notes-title"), body = by("notes-body"), format = by("notes-format");
    const conflict=by("notes-conflict"), status=by("notes-draft-status");
    let storage, timer, frame, base=null, dirty=false, storageError=false, cleared=false;
    function restore(raw) {
      const saved=raw===null?{version:1,title:"",body:"",format:"md"}:JSON.parse(raw);
      if (saved?.version !== 1 || typeof saved.title !== "string" || typeof saved.body !== "string") throw Error("Invalid draft");
      title.value=saved.title; body.value=saved.body;
      format.value=Object.hasOwn(formats,saved.format)?saved.format:"md";
      base=raw; dirty=false; storageError=false; cleared=false; conflict.hidden=true;
    }
    try {
      storage = window.localStorage;
      base=storage.getItem(STORAGE_KEY);
      restore(base);
    } catch (_) { storageError = true; }
    function note() { return normalize({title:title.value, body:body.value}); }
    function update() {
      by("notes-save").disabled = !title.value.trim() && !body.value.trim();
      by("notes-count").textContent = body.value.length.toLocaleString() + " / 200,000 characters";
      by("notes-format-help").textContent = format.value === "pdf" ?
        'PDF opens your browser\'s print dialog. Choose "Save as PDF" (or the PDF option on macOS), then pick a location. Disable headers and footers for a clean document.' :
        "Downloads a " + formats[format.value] + " file. Your browser controls the download location.";
      by("notes-save").textContent = format.value === "pdf" ? "Save as PDF..." : "Save to device";
    }
    function warnConflict(){
      clearTimeout(timer);
      conflict.hidden=false;
      status.textContent="Another tab changed the draft. This tab has unsaved edits. Download a copy before choosing which draft to keep.";
    }
    function storageCleared(){
      // Keep the visible text, but do not recreate deleted site data on pagehide.
      clearTimeout(timer);
      base=null; dirty=false; cleared=true; conflict.hidden=true;
      by("notes-export-status").textContent="";
      status.textContent="Browser storage was cleared. This draft is not saved. Download it before leaving, or edit it to save again.";
    }
    function syncDraft(){
      if(!storage)return;
      try{
        const raw=storage.getItem(STORAGE_KEY);
        if(raw===base)return;
        if(raw===null)return storageCleared();
        if(dirty||cleared)return warnConflict();
        restore(raw);update();
        status.textContent="Draft updated from another tab.";
        by("notes-export-status").textContent="";
      }catch(_){status.textContent="Could not load the other draft. Download a copy before leaving.";}
    }
    function persist() {
      clearTimeout(timer);
      if(!dirty)return;
      try {
        if (!storage) throw Error("Storage unavailable");
        // A storage event may still be queued when the debounce or pagehide fires.
        const current=storage.getItem(STORAGE_KEY);
        if(current!==base)return current===null?storageCleared():warnConflict();
        const raw=JSON.stringify({version:1, ...note(), format:format.value});
        storage.setItem(STORAGE_KEY,raw);
        base=raw; dirty=false; cleared=false; conflict.hidden=true;
        storageError = false; by("notes-draft-status").textContent = "Draft saved in this browser.";
      } catch (_) {
        storageError = true; by("notes-draft-status").textContent = "Browser storage is unavailable or full. Download your notes before leaving this page.";
      }
    }
    function changed() {
      dirty=true;
      update(); clearTimeout(timer); by("notes-export-status").textContent = "";
      if(!conflict.hidden)return;
      by("notes-draft-status").textContent = storageError ? "Draft is only in this tab until it can be saved. Download a copy." : "Saving draft...";
      timer = setTimeout(persist, 250);
    }
    title.addEventListener("input", changed); body.addEventListener("input", changed); format.addEventListener("change", changed);
    window.addEventListener("pagehide", persist);
    window.addEventListener("pageshow",syncDraft);
    window.addEventListener("focus",syncDraft);
    window.addEventListener("storage",event=>{
      if(event.storageArea===storage&&(event.key===STORAGE_KEY||event.key===null))syncDraft();
    });
    by("notes-reload").onclick=()=>{
      try{
        const raw=storage.getItem(STORAGE_KEY);
        if(raw===null)return storageCleared();
        restore(raw);update();by("notes-export-status").textContent="";status.textContent="Saved draft loaded.";
      }
      catch(_){status.textContent="Could not load the other draft. Download your notes before leaving.";}
    };
    by("notes-keep").onclick=()=>{
      try{base=storage.getItem(STORAGE_KEY);dirty=true;persist();}
      catch(_){status.textContent="Could not save this draft. Download your notes before leaving.";}
    };
    by("notes-insert").onclick = () => {
      try {
        const data = evidence();
        const text = "Experiment: " + data.context + "\n" + data.observation + (data.tests ? "\n\nChecks:\n" + data.tests : "");
        if (body.value.length + text.length + 2 > 200000) throw Error("This snapshot would exceed the 200,000-character note limit. Save this note before starting another.");
        body.value += (body.value ? "\n\n" : "") + text; changed(); body.focus();
        by("notes-export-status").textContent = "Experiment snapshot inserted. You can edit it like any other text.";
      } catch (error) { by("notes-export-status").textContent = "Could not insert the experiment. " + error.message; }
    };
    function print(noteToPrint) {
      if (frame) frame.remove();
      frame = document.createElement("iframe");
      frame.title = "Printable notes"; frame.className = "notes-print-frame";
      frame.setAttribute("aria-hidden", "true"); frame.setAttribute("tabindex", "-1");
      frame.setAttribute("sandbox", "allow-same-origin allow-modals");
      frame.srcdoc = printDocument(noteToPrint);
      const current = frame;
      frame.onload = () => {
        try {
          current.contentWindow.focus(); current.contentWindow.print();
          by("notes-export-status").textContent = 'Print dialog requested. Choose "Save as PDF" to save a file. Canceling does not change your notes.';
        } catch (_) { by("notes-export-status").textContent = "This browser could not open printing. Try another browser or save as Word, Markdown or plain text."; }
      };
      document.body.append(frame);
    }
    by("notes-save").onclick = () => {
      persist();
      try {
        if (format.value === "pdf") { print(note()); return; }
        const file = exportFile(note(), format.value), link = document.createElement("a");
        const url = URL.createObjectURL(new Blob([file.data], {type:file.type}));
        link.href = url; link.download = file.name; document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        by("notes-export-status").textContent = "Download requested: " + file.name + ". Your draft stays here.";
      } catch (error) { by("notes-export-status").textContent = "Could not export your notes. " + error.message; }
    };
    update();
    by("notes-draft-status").textContent = storageError ? "Could not restore browser storage. Download a copy of your notes before leaving." :
      base!==null ? "Draft restored from this browser." : "Your draft will be saved in this browser as you type.";
    return {saveDraft:persist};
  }
  return {normalize, filename, markdown, plainText, docxFiles, docx, printDocument, exportFile, init, STORAGE_KEY};
})();
if (typeof module !== "undefined" && module.exports) module.exports = Notes;
