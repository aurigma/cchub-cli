# Generating Designs from Mockups and Importing Products with Assets

This guide shows you how to automatically create design templates for apparel and promotional products. It assumes you have an image of each product variant and know which printing technique to use, where to place the print area, and how large it should be. You'll learn how to generate the templates, create a product in Customer's Canvas Hub, and link each template to the corresponding product variant.

Start with a photo of each shirt color. Measure the printable area once, check its position on a single photo, then use the same measurements for every color. The example produces one product with four variants and four editable design templates.

| Goal | Command | Result |
| --- | --- | --- |
| Check one placement | `generate design-from-mockup --preview` | Local PNG with a print area outline |
| Save one template | `generate design-from-mockup --asset` | Public design in Asset Storage |
| Check the batch | `products import-with-assets --dry-run` | List of combinations and destinations without writes |
| Create templates only | `products import-with-assets --designs-only` | Public designs without a catalog product |
| Create the product | `products import-with-assets` | Product, variants, SKUs, design bindings and a storefront reference |

## 1. Prepare the photos

Create this layout under the repository root. Supply your own images and save the JSON from step 3 as `data/tshirt.json`.

```text
data/
  tshirt.json
  images/
    black.jpg
    blue.jpg
```

- Use one JPG, JPEG or PNG file per color. The filename without its extension sets the Color option and, by default, the SKU. Use unique names. For example, `blue.jpg` and `blue.png` would collide.
- Use the same canvas dimensions, crop, scale and garment position for every color. Overlay the photos to check alignment. One set of coordinates applies to every photo.
- Start with a 1200 × 1200 px canvas for an editor preview. Keep the print area clear of sample artwork and measurement guides. The photo sits under the editable artwork as a **Down Mockup**.
- Keep previews outside `images/`. Every supported image in that folder contributes a color.

## 2. Measure the print area

Use a known physical measurement to establish the scale of the photo. In Photoshop or another image editor, draw a temporary rectangle over the printable part of the garment. Lock its aspect ratio to the real print dimensions.

For example, suppose an A4 rectangle (210 × 297 mm) occupies 420 × 594 px and starts at (390, 300) px on a 1200 × 1200 px photo. Measure from the top-left corner of the canvas to the top-left corner of the rectangle. X increases to the right and Y increases downwards.

```text
Mockup DPI = pixel length × 25.4 / physical length in mm
Width      = 420 × 25.4 / 210 = 50.8 DPI
Height     = 594 × 25.4 / 297 = 50.8 DPI

Position in mm = pixel position × 25.4 / mockup DPI
x_mm = 390 × 25.4 / 50.8 = 195
y_mm = 300 × 25.4 / 50.8 = 150
```

If the two DPI values disagree beyond rounding, check the rectangle proportions and photo perspective. In Photoshop, you can set **Image → Image Size → Resolution** to 50.8 pixels/inch with **Resample** disabled, then read the remaining rectangles in millimeters. Use the same scale for every position.

At this scale the canvas is 600 × 600 mm. Check that each rectangle starts inside the canvas and that `x_mm + width_mm` and `y_mm + height_mm` fit. Remove the measurement layers before exporting the photos.

## 3. Describe the product

Create a starter file in the `data/` folder from step 1. Choose a new filename if you already have a product file because redirection overwrites it.

```sh
npm run --silent dev -- products import-with-assets --example > data/tshirt.json
```

With the installed CLI, use `cchub-cli products import-with-assets --example > data/tshirt.json`. The command prints only JSON and makes no Hub requests. Use `--silent` with npm to keep its script banner out of the file.

The example below is the same starter file. Replace the example measurements and product ID with yours.

```json
{
  "id": 1001,
  "name": "Classic T-shirt",
  "category": "Apparel",
  "colorVariationImageFolder": "images",
  "colorVariationImageResolution": 50.8,
  "printAreas": [
    { "name": "Front A4", "x_mm": 195, "y_mm": 150, "width_mm": 210, "height_mm": 297 },
    { "name": "Chest", "x_mm": 325, "y_mm": 140, "width_mm": 100, "height_mm": 100 }
  ],
  "printTechnologies": [
    {
      "name": "DTG",
      "mode": "fullcolor",
      "settings": { "colorSpace": "rgb" },
      "constraints": { "targetResolution": 300, "allowRaster": true }
    }
  ]
}
```

- `id` is the numeric product identifier in your external catalog. The storefront reference uses this value. Customer's Canvas assigns its own product ID during import.
- `colorVariationImageFolder` resolves relative to the JSON file. `colorVariationImageResolution` sets the photo scale. The separate `targetResolution` applies to printed artwork.
- Each entry in `printAreas` is an alternative **Position**. Each entry in `printTechnologies` is an alternative **Printing Technology**. Give each option value a unique name within its list.

The importer combines every color with every position and technology. Here, 2 colors × 2 positions × 1 technology gives 4 templates. Both blue variants share the SKU `blue`. In this single-surface example, each design has one print area.

### Front and back in one design

Use [sweatshirt.json](examples/sweatshirt.json) to create a two-sided design for each combination of color and printing technology. Copy the JSON into `data/` alongside the `Sweatshirt/` folder. If your files are under `.temp/.data/`, replace `./data/` with `./.temp/.data/` in these commands.

```text
data/
  sweatshirt.json
  Sweatshirt/
    1566_Blue Jean_Flat_Front.png
    1566_Blue Jean_Flat_Back.png
    1566_Blue Spruce_Flat_Front.png
    1566_Blue Spruce_Flat_Back.png
    1566_Ivory_Flat_Front.png
    1566_Ivory_Flat_Back.png
    1566_Terracotta_Flat_Front.png
    1566_Terracotta_Flat_Back.png
```

Move `printAreas` inside each entry in `surfaces`. The order of entries sets the page order. The example uses these settings:

| Surface | imagePattern | Position name | Size (mm) | X, Y (mm) |
| --- | --- | --- | --- | --- |
| Front | `1566_{color}_Flat_Front.png` | Front and back | 297 × 210 (A4 landscape) | 351.5, 420 |
| Back | `1566_{color}_Flat_Back.png` | Front and back | 297 ? 420 | 351.5, 360 |

- The literal prefix and suffix around `{color}` select the files. The captured text supplies Color, including spaces. Use exactly one placeholder. Matching is case-sensitive.
- Both surfaces inherit the folder and DPI from the product. Override either field on a surface if needed. With separate folders you can omit `imagePattern` and use matching filenames such as `front/Ivory.jpg` and `back/Ivory.png`.
- Every surface must have the same colors and position names. The CLI matches positions by name, so dimensions and offsets can differ. To offer another placement combination, add a second matching position name to both lists. Each technology applies to both surfaces.
- The sample uses an estimated 50.8 DPI for 2000 ? 3000 px photos. Verify the measurements and replace external ID `1566` with your catalog ID before publishing.

Preview the front, then save both surfaces in Asset Storage and preview the back:

```sh
npm run dev -- generate design-from-mockup --from ./data/sweatshirt.json --color Ivory --technology DTG --preview-surface Front --preview ./data/front.png
npm run dev -- generate design-from-mockup --from ./data/sweatshirt.json --color Ivory --technology DTG --preview-surface Back --preview ./data/back.png --asset "Samples/Ivory DTG"
```

`--preview-surface` selects only the PNG view and defaults to the first surface. `--asset` saves all surfaces. Use `--color "Blue Jean"` for names with spaces. To select white ink on both surfaces, use `--technology White`. This Colorless mode displays artwork in white and outputs a black separation for the white ink plate.

```sh
npm run dev -- products import-with-assets ./data/sweatshirt.json --dry-run
```

Expect **eight designs**, each listed with `[Front, Back]`. The four color pairs each produce a full-color DTG design and a white-ink design. Once the plan looks right, use the import modes in step 5 with `sweatshirt.json`.

### SKU patterns and option codes

By default, the SKU is the original color name, even if you supply codes. Set `skuPattern` at the product level to build SKUs from codes. The [sweatshirt example](examples/sweatshirt.json) uses these fields:

```json
{
  "skuPattern": "{id}-{color}-{position}-{technology}",
  "colorCodes": { "Ivory": "IV", "Terracotta": "TC", "Blue Jean": "BJ", "Blue Spruce": "BS" }
}
```

| Placeholder | Source | Example |
| --- | --- | --- |
| `{id}` | External product ID | 1566 |
| `{color}` | Exact color name in `colorCodes`, falling back to the original color | TC |
| `{position}` | Optional `code` on each matching entry in `printAreas`, falling back to its name | FB |
| `{technology}` | Optional `code` on a `printTechnologies` entry, falling back to its name | WH |

Use the same position code on every surface. For example, set `"code": "FB"` on both **Front and back** areas and `"code": "WH"` on **White**. The Terracotta variant then gets `1566-TC-FB-WH`. Option labels, filenames and design names stay unchanged.

To share a stock item across printing options, use `{id}-{color}`. Both Terracotta technologies then get `1566-TC`. Literal prefixes such as `CC-` are allowed. Unknown placeholders fail validation. Check the results with `--dry-run` before importing.

**Every full import overwrites existing variant SKUs**, including manual edits in BackOffice. This also applies to `--no-publish`. Neither `--dry-run` nor `--designs-only` writes SKUs.

### Optional printing technologies

For full color, choose `rgb` or `cmyk`. To offer a limited palette, add an entry like this to `printTechnologies`. Replace the example UID with your own.

```json
{
  "name": "Embroidery",
  "mode": "limitedcolor",
  "settings": { "maxColor": 2, "paletteUid": "24AT-DCYO" }
}
```

Prepare a CSV with one row per allowed color, for example:

```csv
Hex,Title
EE5340,Orange
183153,Navy
```

Import it under **Assets → Palettes** in Customer's Canvas. Open the palette's **Properties** and copy its UID into `paletteUid`. With `maxColor` set to 1, the customer still chooses one color from the palette.

For a fixed ink, use `nocolor`. This example shows white artwork in the editor and produces a black separation for production.

```json
{
  "name": "White",
  "mode": "nocolor",
  "settings": {
    "displayColor": "rgb(255,255,255)",
    "outputColor": "cmyk(0%,0%,0%,100%,100%)",
    "useDithering": true
  }
}
```

## 4. Preview one variant

Use Node.js 22.12 or later. Follow the [installation](README.md#installation) and [configuration](README.md#configuration) instructions. Run the examples from the repository root with `npm run dev --`. For the compiled CLI, run `npm run build` and replace that prefix with `npm start --`.

Specify `--asset`, `--preview`, or both. All three modes require Hub access. With `--preview` alone, the CLI creates a temporary private design, renders the PNG, and deletes the design. This requires private design permissions. With both options, the CLI renders the preview from the new or reused public design.

Select exactly one combination using names from the JSON and the image filename.

```sh
npm run dev -- generate design-from-mockup --from ./data/tshirt.json --color blue --position "Front A4" --technology DTG --preview ./data/preview.png
```

The CLI calls `renderDesignPreview` with `UseEmbeddedMockup` to show the print area on the photo embedded in the design.

Check that the outline covers the intended part of the shirt. For this example it should start 390 px from the left and 300 px from the top at the original image size. Adjust the JSON and repeat. The outline appears only in the preview. Preview alone creates no public design.

To experiment with a single photo before preparing a product file, supply the same geometry directly. All four dimensions and offsets are in millimeters. This mode defaults to full-color RGB.

```sh
npm run dev -- generate design-from-mockup --mockup ./data/images/blue.jpg --dpi 50.8 --width 210 --height 297 --x 195 --y 150 --preview ./data/preview.png
```

Save the editable design in Asset Storage with `--asset`. Keep the source photos and product JSON for future imports.

```sh
npm run dev -- generate design-from-mockup --from ./data/tshirt.json --color blue --position "Front A4" --technology DTG --asset "Samples/Blue Front A4"
```

## 5. Check the batch and choose an import mode

First inspect the planned combinations, SKUs and asset paths without creating anything.

```sh
npm run dev -- products import-with-assets ./data/tshirt.json --dry-run
```

Expect four designs under `Public storefront/Classic T-shirt`, including `blue-Front A4-DTG`. The naming pattern is `{color}-{position}-{technology}`. Use `--folder "Samples/Shirts"` to override the destination. Use the same folder for the dry run and import.

Choose one of the following modes. You can go straight to the full import.

**Designs only.** No editor workflow, processing pipeline or storefront ID is required.

```sh
npm run dev -- products import-with-assets ./data/tshirt.json --designs-only
```

**Product with variants.** Replace 101 with the personalization workflow ID, 202 with the order processing pipeline ID and 303 with the storefront ID from your tenant. Use credentials with permission to create the corresponding resources.

```sh
npm run dev -- products import-with-assets ./data/tshirt.json --editor-config-id 101 --pipeline-id 202 --storefront-id 303
```

**Product without a storefront reference.** Create the product, assign SKUs and bind the designs, leaving storefront setup for later.

```sh
npm run dev -- products import-with-assets ./data/tshirt.json --editor-config-id 101 --pipeline-id 202 --no-publish
```

## 6. Verify and rerun

Use the Customer's Canvas product ID from the import summary in place of 301.

```sh
npm run dev -- products get --product-id 301
npm run dev -- products variants list --product-id 301
```

Check the four option combinations and their SKUs. In Asset Storage, open the blue and black designs for the same position and compare their alignment. For a published product, check the storefront reference against external ID `1001`.

The import reuses existing designs by folder and name and looks up products by name. A rerun does not refresh existing artwork or change existing product options. If you change the measurements, test in a fresh folder. For a separate published test product, also choose a new product name and external ID. The import stops on the first failure. It attempts to delete an incomplete new design, but keeps completed designs and the product. Check the reported IDs before retrying. If SKU assignment failed, rerun the full import to apply the SKUs from the product file.
