import { designFromMockupHelp } from "./help/design-from-mockup";
import { parse, resolve } from "node:path";
import { CliUsageError } from "../cli/errors";
import { loadProduct, validateAssetPath, validateMockup } from "./shared/product-import";
import { ProductImportView } from "../views/product-import";
import { MockupVariant } from "../types/prepared-product";
import { DesignOutput, GenerateDesignFromMockupUseCase } from "../use-cases/designs/generate-design-from-mockup";
import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { Command, Option } from "commander";
import { DesignGenerator } from "../services/designs/design-generator";
import { DesignSaveService } from "../services/designs/design-save-service";
import { parseNonEmptyString, parseNonNegativeNumber } from "../cli/option-parsers";

type MockupOptions = DesignOutput & {
    from?: string; color?: string; position?: string; technology?: string;
    mockup?: string; dpi?: number; width?: number; height?: number; x?: number; y?: number;
};

const GENERATION_TARGETS = ["cchub", "local"] as const;
type GenerationTarget = typeof GENERATION_TARGETS[number];

interface GenerateHelloWorldOptions {
    target: GenerationTarget;
    filename: string;
    image?: string;
}

interface GenerateVdpDesignOptions {
    ownerId: string;
    filename: string;
}

@injectable()
export class GenerateCommands {

    constructor(
        @inject(GenerateDesignFromMockupUseCase) private readonly mockup: GenerateDesignFromMockupUseCase,
        @inject(ProductImportView) private readonly importView: ProductImportView,
        @inject(DesignGenerator) private readonly designGenerator: DesignGenerator,
        @inject(DesignSaveService) private readonly designSaveService: DesignSaveService,
        @inject("Logger") private readonly logger: Logger
    ) {
        this.designGenerator = designGenerator;
        this.designSaveService = designSaveService;
        this.logger = logger;
    }

    public addCli(parentCommand: Command) {
        const command = parentCommand.command("generate")
            .description("Allows to generate designs and save them.");

        command.command("design-from-mockup")
            .description("Create a design from a photo or a single variant in a product JSON file")
            .option("--from <file>", "Product JSON file", parseNonEmptyString)
            .option("--color <name>", "Color captured from the image filename", parseNonEmptyString)
            .option("--position <name>", "Print area name", parseNonEmptyString)
            .option("--technology <name>", "Printing technology name", parseNonEmptyString)
            .option("--mockup <file>", "JPG, JPEG or PNG photo", parseNonEmptyString)
            .option("--dpi <number>", "Mockup resolution", parseNonNegativeNumber)
            .option("--width <mm>", "Print width", parseNonNegativeNumber)
            .option("--height <mm>", "Print height", parseNonNegativeNumber)
            .option("--x <mm>", "Left offset", parseNonNegativeNumber)
            .option("--y <mm>", "Top offset", parseNonNegativeNumber)
            .option("--asset <path>", "Public design path including name", parseNonEmptyString)
            .option("--preview-surface <name>", "Surface to preview (default: first)", parseNonEmptyString)
            .option("--preview <file>", "Save PNG with print area outline", parseNonEmptyString)
            .addHelpText("after", designFromMockupHelp)
            .action(options => this.generateMockup(options));

        command
            .command("hello-world")
            .description("Generates a hello-world design.")
            .addOption(
                new Option("-t, --target <target>", "Target where to save the result")
                    .choices([...GENERATION_TARGETS])
                    .makeOptionMandatory()
            )
            .requiredOption("-f, --filename <filename>", "Target filename.", parseNonEmptyString)
            .option("-i, --image <source>", "Source for create image in design. Can be a file path, asset storage ID, or URL", parseNonEmptyString)
            .action(async (options: GenerateHelloWorldOptions) => {
                await this.handleHelloWorld(options);
            });

        command
            .command("sample-vdp-design")
            .description("Generates a design to test VDP functionality.")
            .option("-f, --filename <filename>", "A target filename.", parseNonEmptyString)
            .option("-o, --ownerId <ownerId>", "A target owner ID. Omit to make it public.", parseNonEmptyString)
            .action(async (options: GenerateVdpDesignOptions) => {
                await this.handleSampleVdpDesign(options);
            });

        return command;
    }

    private async generateMockup(options: MockupOptions) {
        this.validateOutput(options);
        const variant = options.from
            ? await this.selectVariant(options.from, options)
            : await this.directVariant(options);
        const result = await this.mockup.execute(variant, options);
        this.importView.design(options, result);
    }

    private async selectVariant(from: string, options: MockupOptions): Promise<MockupVariant> {
        const { color, position, technology, mockup, dpi, width, height, x, y } = options;
        if ([mockup, dpi, width, height, x, y].some(v => v !== undefined)) {
            throw new CliUsageError("Use either --from or direct mockup parameters.");
        }
        const { variants } = await loadProduct(from);
        const matches = variants.filter(v => (!color || v.color === color)
            && (!position || v.position === position) && (!technology || v.technology.name === technology));
        if (matches.length !== 1) {
            throw new CliUsageError("Matched " + matches.length + " variants. Select one with --color, --position and --technology.");
        }
        if (options.preview) {
            const images = variants.flatMap(v => v.surfaces.map(s => s.image));
            this.validatePreviewPath([from, ...images], options.preview);
        }
        return matches[0];
    }

    private async directVariant(options: MockupOptions): Promise<MockupVariant> {
        const { color, position, technology, mockup, dpi, width, height, x, y } = options;
        if (color || position || technology) throw new CliUsageError("Variant filters require --from.");
        if (!mockup || !dpi || !width || !height || x === undefined || y === undefined) {
            throw new CliUsageError("Supply --from or --mockup with positive --dpi, --width, --height and offsets --x, --y.");
        }
        await validateMockup(mockup);
        if (options.preview) this.validatePreviewPath([mockup], options.preview);
        return {
            color: parse(mockup).name, position: "Front",
            surfaces: [{
                name: "Front", image: mockup, dpi,
                area: { name: "Front", x_mm: x, y_mm: y, width_mm: width, height_mm: height }
            }],
            technology: { name: "RGB", mode: "fullcolor", settings: { colorSpace: "rgb" } }
        };
    }

    private validateOutput({ asset, preview, previewSurface }: DesignOutput) {
        if (previewSurface && !preview) throw new CliUsageError("--preview-surface requires --preview.");
        if (!asset && !preview) throw new CliUsageError("Specify --asset or --preview.");
        validateAssetPath(asset);
    }

    private validatePreviewPath(inputs: string[], preview: string): void {
        const output = resolve(preview).toLowerCase();
        if (inputs.some(input => resolve(input).toLowerCase() === output)) {
            throw new CliUsageError("Preview would overwrite an input file: " + preview);
        }
    }

    private async handleHelloWorld(options: GenerateHelloWorldOptions): Promise<void> {
        this.logger.debug(`Entered GenerateCommands.handleHelloWorld. options=${JSON.stringify(options)}.`);

        const helloWorldProduct = await this.designGenerator.generateHelloWorld(options.image);

        if (options.target === "local") {
            this.logger.debug(`Target branch selected: local. filename=${options.filename}`);
            await this.designSaveService.saveAsPreview(helloWorldProduct, options.filename);
        } else {
            this.logger.debug(`Target branch selected: cchub. filename=${options.filename}`);
            const newDesignId = await this.designSaveService.saveToCCHub(helloWorldProduct, options.filename);
            console.log(newDesignId);
        }

        this.logger.info(`Hello-world design generation completed successfully. target=${options.target}, filename=${options.filename}`);
    }

    private async handleSampleVdpDesign(options: GenerateVdpDesignOptions) {
        this.logger.debug(`Entered GenerateCommands.handleSampleVdpDesign.`);

        this.logger.debug(`Attempting to generate a design...`);
        const vdpDesign = await this.designGenerator.generateVdpDesign();

        const timestamp = new Date().valueOf();
        const filename = `${options.filename ?? "VDP"} [${timestamp}]`;
        this.logger.debug(`Attempting to save a design as ${filename}`);

        const newDesignId = await this.designSaveService.saveToCCHub(vdpDesign, filename, options.ownerId);

        this.logger.info(`Sample VDP design generation completed successfully.`);

        console.log(newDesignId);
    }
}
