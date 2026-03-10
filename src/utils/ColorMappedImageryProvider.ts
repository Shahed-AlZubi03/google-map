import { Event as CesiumEvent } from 'cesium';
import type {
    ImageryProvider,
    Rectangle,
    Credit,
    Request,
    ImageryTypes
} from 'cesium';

/**
 * A custom Cesium ImageryProvider that fetches tiles from a base provider
 * (like CartoDB Positron) and recolours the pixels via a hidden Canvas:
 * - Water (light blue) -> Dark Blue
 * - Vegetation (green) -> Dark Green 
 * - Ground (white/grey) -> Dark Brown
 */
export class ColorMappedImageryProvider {
    private _baseProvider: ImageryProvider;

    // Cesium ImageryProvider interface properties
    defaultNightAlpha: number | undefined;
    defaultDayAlpha: number | undefined;
    hasAlphaChannel: boolean = true;
    defaultAlpha: number | undefined;
    defaultBrightness: number | undefined;
    defaultContrast: number | undefined;
    defaultHue: number | undefined;
    defaultSaturation: number | undefined;
    defaultGamma: number | undefined;
    defaultMinificationFilter: any;
    defaultMagnificationFilter: any;

    constructor(baseProvider: ImageryProvider) {
        this._baseProvider = baseProvider;
    }

    // @ts-ignore
    get ready(): boolean {
        return this._baseProvider.ready;
    }

    // @ts-ignore
    get readyPromise(): Promise<boolean> {
        return this._baseProvider.readyPromise;
    }

    get rectangle(): Rectangle {
        return this._baseProvider.rectangle;
    }

    get tileWidth(): number {
        return this._baseProvider.tileWidth;
    }

    get tileHeight(): number {
        return this._baseProvider.tileHeight;
    }

    get maximumLevel(): number | undefined {
        return this._baseProvider.maximumLevel;
    }

    get minimumLevel(): number {
        return this._baseProvider.minimumLevel;
    }

    get tilingScheme(): any {
        return this._baseProvider.tilingScheme;
    }

    get errorEvent(): CesiumEvent {
        return this._baseProvider.errorEvent;
    }

    // @ts-ignore
    get format(): string {
        return this._baseProvider.format;
    }

    get proxy(): any {
        return this._baseProvider.proxy;
    }

    get tileDiscardPolicy(): any {
        return this._baseProvider.tileDiscardPolicy;
    }

    get credit(): Credit {
        return this._baseProvider.credit;
    }

    getTileCredits(x: number, y: number, level: number): Credit[] {
        return this._baseProvider.getTileCredits(x, y, level);
    }

    pickFeatures(x: number, y: number, level: number, longitude: number, latitude: number): Promise<any> | undefined {
        return this._baseProvider.pickFeatures(x, y, level, longitude, latitude);
    }

    async requestImage(x: number, y: number, level: number, request?: Request): Promise<ImageryTypes | undefined> {
        const imageOrCanvas = await this._baseProvider.requestImage(x, y, level, request);
        if (!imageOrCanvas) return undefined;

        // Create a unique canvas for this specific tile request to avoid race conditions
        const canvas = document.createElement('canvas');
        canvas.width = this.tileWidth;
        canvas.height = this.tileHeight;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return imageOrCanvas;

        // Draw the original tile
        // @ts-ignore - Cesium's ImageryTypes (Image | Canvas | ImageBitmap) parameter applies here
        context.drawImage(imageOrCanvas, 0, 0);

        // Grab the pixels
        let imageData;
        try {
            imageData = context.getImageData(0, 0, this.tileWidth, this.tileHeight);
        } catch (e) {
            // Fallback if canvas is tainted (CORS issue)
            return imageOrCanvas;
        }

        const data = imageData.data;

        // Recolour pixels
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const a = data[i + 3];

            if (a === 0) continue; // Skip fully transparent pixels

            // Heuristics for CartoDB Positron / OSM default colours:
            // Water is usually tinted blue (b > r, g)
            // Vegetation is usually tinted green (g > r, b)
            // Land/Urban is mostly grey/white (r ≈ g ≈ b)

            const isWater = b > r && b > g && b > 200 && r < 220;
            const isGreen = g > r && g > b + 10 && g > 150;

            if (isWater) {
                // Dark Blue (e.g. #0A192F)
                data[i] = 10;
                data[i + 1] = 25;
                data[i + 2] = 47;
            } else if (isGreen) {
                // Dark Green (e.g. #3f8843ff)
                data[i] = 30;
                data[i + 1] = 63;
                data[i + 2] = 32;
            } else {
                // Assume everything else is ground -> Dark Brown (#3b2f2f)
                // Only apply if it's relatively bright (not already lines/text)
                if (r > 200 && g > 200 && b > 200) {
                    data[i] = 169;
                    data[i + 1] = 129;
                    data[i + 2] = 101;
                } else {
                    // Darken anything else remaining slightly to fit the theme
                    data[i] = Math.max(0, r - 50);
                    data[i + 1] = Math.max(0, g - 50);
                    data[i + 2] = Math.max(0, b - 50);
                }
            }
        }

        // Put pixels back
        context.putImageData(imageData, 0, 0);

        return canvas;
    }
}
