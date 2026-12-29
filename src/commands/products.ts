import { importWithAssetsHelp, productExample } from "./help/import-with-assets";
import { loadProduct, validateAssetPath } from "./shared/product-import";
import { ProductImportView } from "../views/product-import";
import { ImportOptions, ImportProductWithAssetsUseCase } from "../use-cases/products/import-product-with-assets";
import { listFormatOption, ListFormatOptions } from "../cli/list-format-option";
import { ListView } from "../views/list";
import { Command, Option } from "commander";
import { inject, injectable } from "tsyringe";
import { ProductsVariantsCommands } from "./products/variants";
import { PriceCommands } from "./products/price";
import { CliUsageError } from "../cli/errors";
import { parseNonEmptyString, parsePositiveInteger } from "../cli/option-parsers";
import { StorefrontApiClientBuilder } from "../services/api/storefront-api-client-builder";
import { ListProductsUseCase } from "../use-cases/products/list-products";
import { ProductListRow, ProductsView } from "../views/products";

interface GetProductOptions {
    productId: number;
    productVersionId?: number;
}

interface ListProductsOptions extends ListFormatOptions {
    tag: string[];
    customField: string[];
}

@injectable()
export class ProductsCommands {
    constructor(
        @inject(ImportProductWithAssetsUseCase) private readonly importer: ImportProductWithAssetsUseCase,
        @inject(ProductImportView) private readonly importView: ProductImportView,
        @inject(ProductsVariantsCommands) private readonly variantsCommands: ProductsVariantsCommands,
        @inject(PriceCommands) private readonly priceCommands: PriceCommands,
        @inject(StorefrontApiClientBuilder) private readonly storefrontApi: StorefrontApiClientBuilder,
        @inject(ProductsView) private readonly view: ProductsView,
        @inject("productsListView") private readonly listView: ListView<ProductListRow>,
        @inject(ListProductsUseCase) private readonly listProducts: ListProductsUseCase
    ) {}

    public addCli(parentCommand: Command): Command {
        const command = parentCommand.command("products").description("Allows to work with products");
        command.command("import-with-assets")
            .description("Import a product and design templates. Full imports overwrite existing variant SKUs.")
            .argument("[file]", "Product JSON file (required unless using --example)", parseNonEmptyString)
            .addOption(new Option("--example", "Print starter product JSON to stdout and exit")
                .conflicts(["folder", "dryRun", "designsOnly", "editorConfigId", "pipelineId", "storefrontId", "publish"]))
            .option("--folder <path>", "Public design folder", parseNonEmptyString)
            .option("--dry-run", "Plan variants without calling Hub")
            .option("--designs-only", "Create only the public templates")
            .option("--editor-config-id <id>", "Personalization workflow ID", parsePositiveInteger)
            .option("--pipeline-id <id>", "Processing pipeline ID", parsePositiveInteger)
            .option("--storefront-id <id>", "Publish to this storefront", parsePositiveInteger)
            .option("--no-publish", "Skip the storefront reference")
            .addHelpText("after", importWithAssetsHelp)
            .action((file, options) => this.importProduct(file, options));

        command.command("list")
            .addOption(listFormatOption())
            .description("Lists products with their personalization workflows and pipelines")
            .option("--tag <tag>", "Require a product tag (repeatable)",
                (value: string, previous: string[]) => [...previous, parseNonEmptyString(value)], [])
            .option("--custom-field <key=value>", "Filter by a custom field (repeatable)",
                (value: string, previous: string[]) => [...previous, parseNonEmptyString(value)], [])
            .action(async (options: ListProductsOptions) => { await this.list(options); });
        command.command("get")
            .description("Shows product details and storefront identifiers")
            .requiredOption("-p, --product-id <number>", "Product ID", parsePositiveInteger)
            .option("--product-version-id <number>", "Product version ID", parsePositiveInteger)
            .action(async (options: GetProductOptions) => { await this.get(options); });
        this.variantsCommands.addCli(command);
        this.priceCommands.addCli(command);
        return command;
    }

    private async importProduct(file: string | undefined, options: ImportOptions & { example?: boolean }): Promise<void> {
        if (options.example) {
            if (file) throw new CliUsageError("Use --example without an input file.");
            this.importView.example(productExample);
            return;
        }
        if (!file) throw new CliUsageError("Specify a product JSON file or use --example.");


        this.validateImportOptions(options);
        const input = await loadProduct(file);
        const result = await this.importer.execute(input, options, event => this.importView.progress(event));
        this.importView.summary(result, options.dryRun);
    }

    private validateImportOptions(options: ImportOptions): void {
        validateAssetPath(options.folder);
        if (!options.dryRun && !options.designsOnly) {
            if (!options.editorConfigId || !options.pipelineId) {
                throw new CliUsageError("Product import requires --editor-config-id and --pipeline-id.");
            }
            if (options.publish && !options.storefrontId) {
                throw new CliUsageError("Specify --storefront-id or --no-publish.");
            }
        }
    }

    private async list(options: ListProductsOptions): Promise<void> {
        const fields = new Map<string, string>();
        for (const entry of options.customField) {
            const separator = entry.indexOf("=");
            const key = separator < 0 ? "" : entry.slice(0, separator).trim();
            if (!key) {
                throw new CliUsageError("--custom-field requires key=value with a non-empty key");
            }
            if (fields.has(key)) {
                throw new CliUsageError(`--custom-field was specified more than once for "${key}"`);
            }
            fields.set(key, entry.slice(separator + 1));
        }
        const products = await this.listProducts.execute({
            tags: options.tag.length ? options.tag : undefined,
            customFields: fields.size ? Object.fromEntries(fields) : undefined
        });
        this.listView.print(products, options.format);
    }

    private async get(options: GetProductOptions): Promise<void> {
        const client = await this.storefrontApi.buildProductsApiClient();
        const product = await client.getProduct(options.productId, options.productVersionId);
        console.log(this.view.detailsAsTable(product));
    }
}
