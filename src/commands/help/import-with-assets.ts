export const productExample = `{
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
}`;

export const importWithAssetsHelp = `
Input JSON:
${productExample.replace(/^/gm, "  ")}

How it works:
  Place one JPG, JPEG or PNG per color in images/ next to product.json.
  The filename supplies the color (blue.jpg -> blue).
  Variants = colors x print areas x printing technologies.
  Dimensions and offsets are in mm from the top left of each photo.
  Set colorVariationImageResolution to the mockup DPI.

Optional fields:
  surfaces      Group multiple sides into one design per variant.
  imagePattern  Match filenames such as 1566_{color}_Flat_Front.png.
  skuPattern    Build SKUs using {id}, {color}, {position} and {technology}.
  colorCodes    Map color names to short codes for skuPattern.

Examples:
  cchub-cli products import-with-assets --example > product.json
  cchub-cli products import-with-assets product.json --dry-run
  cchub-cli products import-with-assets product.json --designs-only
  cchub-cli products import-with-assets product.json --editor-config-id 101 --pipeline-id 202 --no-publish

For a full import, replace the IDs and choose --storefront-id or --no-publish.
See PRODUCT_IMPORT_WITH_ASSETS.md and examples/sweatshirt.json in the repository.
`;
