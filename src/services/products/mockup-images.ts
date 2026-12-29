import { readdir, stat } from "node:fs/promises";
import { extname, parse, resolve } from "node:path";
import { isName } from "./product-import-validation";

function supported(file: string) {
    return [".jpg", ".jpeg", ".png"].includes(extname(file).toLowerCase());
}

export async function checkMockup(file: string): Promise<void> {
    if (!supported(file)) throw new Error("Expected a JPG, JPEG or PNG mockup: " + file);
    const info = await stat(file);
    if (!info.isFile() || !info.size) throw new Error("Missing or empty mockup: " + file);
}

function colorMatcher(pattern?: string) {
    if (pattern === undefined) return (file: string) => parse(file).name;
    if (typeof pattern !== "string" || pattern.split("{color}").length !== 2 || !isName(pattern)) {
        throw new Error("imagePattern must be a filename with exactly one {color} placeholder.");
    }
    const [prefix, suffix] = pattern.split("{color}");
    return (file: string) => file.startsWith(prefix) && file.endsWith(suffix)
        ? file.slice(prefix.length, file.length - suffix.length) : undefined;
}

/** Index the matching files by the color captured from their filenames. */
export async function collectImages(directory: string, name: string, pattern?: string): Promise<Map<string, string>> {
    const match = colorMatcher(pattern);
    const files = (await readdir(directory, { withFileTypes: true }))
        .filter(entry => entry.isFile() && supported(entry.name)).map(entry => entry.name).sort();
    if (!files.length) throw new Error("No JPG, JPEG or PNG mockups in " + directory);

    const images = new Map<string, string>();
    for (const file of files) {
        const color = match(file);
        if (color === undefined) continue;
        if (!isName(color) || images.has(color)) throw new Error("Invalid or duplicate color on " + name + ": " + file);
        const image = resolve(directory, file);
        await checkMockup(image);
        images.set(color, image);
    }
    if (!images.size) throw new Error("No images match " + pattern + " for " + name);

    return images;
}
