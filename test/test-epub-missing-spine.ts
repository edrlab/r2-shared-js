import test from "ava";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as yazl from "yazl";

import { EpubParsePromise } from "@parser/epub";

import { initGlobalConverters_GENERIC, initGlobalConverters_SHARED } from "../src/init-globals";

initGlobalConverters_SHARED();
initGlobalConverters_GENERIC();

const CONTAINER_XML = [
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
    "<container version=\"1.0\" xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\">",
    "<rootfiles>",
    "<rootfile full-path=\"OEBPS/content.opf\" media-type=\"application/oebps-package+xml\"/>",
    "</rootfiles>",
    "</container>",
].join("\n");

const NCX = [
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
    "<ncx xmlns=\"http://www.daisy.org/z3986/2005/ncx/\" version=\"2005-1\">",
    "<head></head>",
    "<docTitle><text>Test</text></docTitle>",
    "<navMap></navMap>",
    "</ncx>",
].join("\n");

const XHTML = [
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
    "<html xmlns=\"http://www.w3.org/1999/xhtml\"><head><title>Chapter</title></head><body><p>Hello</p></body></html>",
].join("\n");

function opfXml(spine: string): string {
    return [
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
        "<package xmlns=\"http://www.idpf.org/2007/opf\" version=\"2.0\" unique-identifier=\"uid\">",
        "<metadata xmlns:dc=\"http://purl.org/dc/elements/1.1/\">",
        "<dc:identifier id=\"uid\">urn:uuid:r2-shared-js-missing-spine</dc:identifier>",
        "<dc:title>Missing spine</dc:title>",
        "<dc:language>en</dc:language>",
        "</metadata>",
        "<manifest>",
        "<item id=\"ncx\" href=\"toc.ncx\" media-type=\"application/x-dtbncx+xml\"/>",
        "<item id=\"c1\" href=\"c1.xhtml\" media-type=\"application/xhtml+xml\"/>",
        "</manifest>",
        spine,
        "</package>",
    ].join("\n");
}

function buildEpub(filePath: string, spine: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const zip = new yazl.ZipFile();
        zip.addBuffer(Buffer.from("application/epub+zip", "utf8"), "mimetype", { compress: false });
        zip.addBuffer(Buffer.from(CONTAINER_XML, "utf8"), "META-INF/container.xml");
        zip.addBuffer(Buffer.from(opfXml(spine), "utf8"), "OEBPS/content.opf");
        zip.addBuffer(Buffer.from(NCX, "utf8"), "OEBPS/toc.ncx");
        zip.addBuffer(Buffer.from(XHTML, "utf8"), "OEBPS/c1.xhtml");
        zip.outputStream.pipe(fs.createWriteStream(filePath)).
            on("close", () => resolve()).
            on("error", reject);
        zip.end();
    });
}

test.serial("EPUB without a spine element is rejected", async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "r2-shared-js-spine-"));
    const filePath = path.join(dir, "missing-spine.epub");
    try {
        await buildEpub(filePath, "");
        let error: unknown;
        try {
            await EpubParsePromise(filePath);
        } catch (err) {
            error = err;
        }
        t.truthy(error, "expected the parser to reject an EPUB without a spine");
        t.regex(String(error), /spine/i);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test.serial("EPUB with a spine element still parses", async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "r2-shared-js-spine-"));
    const filePath = path.join(dir, "with-spine.epub");
    try {
        await buildEpub(filePath, "<spine toc=\"ncx\"><itemref idref=\"c1\"/></spine>");
        const publication = await EpubParsePromise(filePath);
        t.is(publication.Spine?.length, 1);
        t.regex(publication.Spine?.[0].Href || "", /(^|\/)c1\.xhtml$/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
