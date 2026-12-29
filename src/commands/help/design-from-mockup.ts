export const designFromMockupHelp = `
Input modes:
  --mockup  Supply a photo, its DPI, print width and height, and x/y offsets
            in mm from the top left. This creates a full-color RGB design.
  --from    Read a product JSON file. Select one variant with --color,
            --position and --technology as needed. All surfaces are included.

Output:
  Specify --asset, --preview or both. Preview alone uses a temporary private
  design. Use --preview-surface to choose which side appears in the PNG.

Examples:
  cchub-cli generate design-from-mockup --mockup images/blue.jpg --dpi 50.8 --width 210 --height 297 --x 195 --y 150 --preview preview.png
  cchub-cli generate design-from-mockup --from product.json --color blue --position "Front A4" --technology DTG --asset "Samples/Blue A4"

Product JSON:
  cchub-cli products import-with-assets --help
  cchub-cli products import-with-assets --example > product.json

See PRODUCT_IMPORT_WITH_ASSETS.md for photo preparation and DPI measurements.
`;
