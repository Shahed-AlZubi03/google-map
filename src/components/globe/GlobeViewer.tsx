import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Viewer as CesiumViewer,
  Cartesian3,
  Color,
  Ion,
  Math as CesiumMath,
  PostProcessStage,
  GoogleMaps,
  OpenStreetMapImageryProvider,
  createGooglePhotorealistic3DTileset,
  createWorldTerrainAsync,
  Request as CesiumRequest
} from 'cesium';
import { Viewer, Globe, Scene, Camera, useCesium } from 'resium';
import EntityClickHandler from './EntityClickHandler';
import type { TrackedEntityInfo } from './EntityClickHandler';
import {
  CRT_SHADER,
  NVG_SHADER,
  FLIR_SHADER,
  SHADER_DEFAULTS,
  type ShaderMode,
} from '../../shaders/postprocess';

// Configure API keys
const GOOGLE_API_KEY = import.meta.env.VITE_GOOGLE_API_KEY;
if (GOOGLE_API_KEY) {
  GoogleMaps.defaultApiKey = GOOGLE_API_KEY;
}

const CESIUM_ION_TOKEN = import.meta.env.VITE_CESIUM_ION_TOKEN;
if (CESIUM_ION_TOKEN) {
  Ion.defaultAccessToken = CESIUM_ION_TOKEN;
}

interface GlobeViewerProps {
  theme?: 'dark' | 'light';
  shaderMode: ShaderMode;
  mapTiles: 'google' | 'osm';
  onCameraChange?: (lat: number, lon: number, alt: number, heading: number, pitch: number) => void;
  onViewerReady?: (viewer: CesiumViewer) => void;
  onTrackEntity?: (info: TrackedEntityInfo | null) => void;
  onCctvClick?: (cameraData: any) => void;
  children?: React.ReactNode;
}

// Default camera: Sydney, Australia — zoomed out to see the full globe
const DEFAULT_POSITION = Cartesian3.fromDegrees(151.2093, -33.8688, 20_000_000);
const DEFAULT_HEADING = CesiumMath.toRadians(0);
const DEFAULT_PITCH = CesiumMath.toRadians(-90);

// Stable constants — prevents resium from recreating the Viewer on every render
const CONTEXT_OPTIONS = {
  webgl: {
    alpha: false,
    depth: true,
    stencil: false,
    antialias: true,
    preserveDrawingBuffer: true,
  },
};
const SCENE_BG_COLOR_DARK = new Color(0.04, 0.04, 0.04, 1.0);
const SCENE_BG_COLOR_LIGHT = new Color(0.9, 0.9, 0.9, 1.0);

/** Apply OpenStreetMap imagery to the viewer as a fallback */
function applyOSM(viewer: CesiumViewer, theme: 'dark' | 'light') {
  if (viewer.isDestroyed()) return;
  // Use a lighter carto base map for light mode, standard OSM for dark mode as fallback
  const url = theme === 'light'
    ? 'https://a.basemaps.cartocdn.com/light_all/'
    : 'https://tile.openstreetmap.org/';

  const osmProvider = new OpenStreetMapImageryProvider({ url });

  viewer.imageryLayers.removeAll();

  if (theme === 'dark') {
    // Override requestImage to recolor tiles on the fly
    const originalRequestImage = osmProvider.requestImage.bind(osmProvider);
    (osmProvider as any).requestImage = async function (x: number, y: number, level: number, request: CesiumRequest) {
      const imageOrCanvas = await originalRequestImage(x, y, level, request);
      if (!imageOrCanvas) return undefined;

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return imageOrCanvas;

      // @ts-ignore
      context.drawImage(imageOrCanvas, 0, 0);

      let imageData;
      try {
        imageData = context.getImageData(0, 0, 256, 256);
      } catch (e) {
        return imageOrCanvas;
      }

      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];

        if (a === 0) continue;

        const isWater = b > r && b > g && b > 200 && r < 220;
        const isGreen = g > r && g > b + 10 && g > 150;

        if (isWater) {
          data[i] = 10; data[i + 1] = 25; data[i + 2] = 47;
        } else if (isGreen) {
          data[i] = 63; data[i + 1] = 136; data[i + 2] = 67;
        } else {
          if (r > 200 && g > 200 && b > 200) {
            data[i] = 169; data[i + 1] = 129; data[i + 2] = 101;
          } else {
            data[i] = Math.max(0, r - 50);
            data[i + 1] = Math.max(0, g - 50);
            data[i + 2] = Math.max(0, b - 50);
          }
        }
      }
      context.putImageData(imageData, 0, 0);
      return canvas;
    };

    viewer.imageryLayers.addImageryProvider(osmProvider);

    // Add text labels back over the top using CartoDB Dark Matter ONLY LABELS
    const labelsProvider = new OpenStreetMapImageryProvider({
      url: 'https://a.basemaps.cartocdn.com/dark_only_labels/'
    });
    viewer.imageryLayers.addImageryProvider(labelsProvider);
  } else {
    viewer.imageryLayers.addImageryProvider(osmProvider);
    // Add labels back over the top using CartoDB Light All ONLY LABELS
    const labelsProvider = new OpenStreetMapImageryProvider({
      url: 'https://a.basemaps.cartocdn.com/light_only_labels/'
    });
    viewer.imageryLayers.addImageryProvider(labelsProvider);
  }
}

/**
 * Inner component that lives inside <Viewer> so it can use useCesium().
 * Manages PostProcessStage lifecycle safely.
 */
function ShaderManager({ shaderMode }: { shaderMode: ShaderMode }) {
  const { viewer } = useCesium();
  const shaderStageRef = useRef<PostProcessStage | null>(null);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;

    // Remove existing shader
    if (shaderStageRef.current) {
      try {
        viewer.scene.postProcessStages.remove(shaderStageRef.current);
      } catch {
        // Stage may already have been removed if viewer was recreated
      }
      shaderStageRef.current = null;
    }

    if (shaderMode === 'none') return;

    let fragmentShader: string;
    let uniforms: Record<string, unknown>;

    switch (shaderMode) {
      case 'crt':
        fragmentShader = CRT_SHADER;
        uniforms = { ...SHADER_DEFAULTS.crt };
        break;
      case 'nvg':
        fragmentShader = NVG_SHADER;
        uniforms = { ...SHADER_DEFAULTS.nvg };
        break;
      case 'flir':
        fragmentShader = FLIR_SHADER;
        uniforms = { ...SHADER_DEFAULTS.flir };
        break;
      default:
        return;
    }

    const stage = new PostProcessStage({ fragmentShader, uniforms });
    viewer.scene.postProcessStages.add(stage);
    shaderStageRef.current = stage;

    return () => {
      if (shaderStageRef.current && viewer && !viewer.isDestroyed()) {
        try {
          viewer.scene.postProcessStages.remove(shaderStageRef.current);
        } catch {
          // Cleanup best-effort
        }
        shaderStageRef.current = null;
      }
    };
  }, [shaderMode, viewer]);

  return null;
}

export default function GlobeViewer({ theme = 'dark', shaderMode, mapTiles, onCameraChange, onViewerReady, onTrackEntity, onCctvClick, children }: GlobeViewerProps) {
  const viewerRef = useRef<CesiumViewer | null>(null);
  const [google3dReady, setGoogle3dReady] = useState(false);
  const google3dTilesetRef = useRef<any>(null);

  // Apply Google 3D Tiles on viewer ready
  const handleViewerReady = useCallback(async (viewer: CesiumViewer) => {
    viewerRef.current = viewer;

    // Configure globe defaults
    const globe = viewer.scene.globe;
    if (globe) {
      globe.baseColor = theme === 'light' ? Color.WHITE : Color.BLACK;
      globe.depthTestAgainstTerrain = true;
      globe.showGroundAtmosphere = true;
      globe.translucency.enabled = false;
      globe.translucency.frontFaceAlpha = 1.0;
      globe.translucency.backFaceAlpha = 1.0;
      // Add water effect
      globe.showWaterEffect = true;
    }

    // Add 3D Terrain
    createWorldTerrainAsync().then(terrainProvider => {
      if (!viewer.isDestroyed()) {
        viewer.terrainProvider = terrainProvider;
      }
    }).catch(err => {
      console.warn('Failed to load world terrain:', err);
    });

    // Only attempt Google tiles if mapTiles === 'google'
    if (mapTiles === 'google' && GOOGLE_API_KEY) {
      try {
        // Clear imagery & hide the globe so its black surface doesn't bleed
        // through gaps in the Google 3D tileset
        viewer.imageryLayers.removeAll();
        if (globe) globe.show = false;
        const tileset = await createGooglePhotorealistic3DTileset();
        if (!viewer.isDestroyed()) {
          viewer.scene.primitives.add(tileset);
          google3dTilesetRef.current = tileset;
          setGoogle3dReady(true);
        }
      } catch (err) {
        console.warn('Google 3D Tiles failed to load — falling back to OSM.', err);
        if (globe) globe.show = true;
        applyOSM(viewer, theme);
      }
    } else {
      if (globe) globe.show = true;
      applyOSM(viewer, theme);
    }

    // Fly to default position
    viewer.camera.flyTo({
      destination: DEFAULT_POSITION,
      orientation: {
        heading: DEFAULT_HEADING,
        pitch: DEFAULT_PITCH,
        roll: 0,
      },
      duration: 3,
    });

    // Camera move listener — report position to parent
    viewer.camera.changed.addEventListener(() => {
      if (!onCameraChange || viewer.isDestroyed()) return;
      const carto = viewer.camera.positionCartographic;
      onCameraChange(
        CesiumMath.toDegrees(carto.latitude),
        CesiumMath.toDegrees(carto.longitude),
        carto.height,
        CesiumMath.toDegrees(viewer.camera.heading),
        CesiumMath.toDegrees(viewer.camera.pitch),
      );
    });
    // Lower the threshold so it fires more frequently
    viewer.camera.percentageChanged = 0.01;

    onViewerReady?.(viewer);
  }, [onCameraChange, onViewerReady, mapTiles]);

  // React to mapTiles changes after initial mount
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    const globe = viewer.scene.globe;

    if (mapTiles === 'google' && !google3dReady && GOOGLE_API_KEY) {
      // Switch to Google 3D Tiles — hide globe & strip OSM imagery
      viewer.imageryLayers.removeAll();
      if (globe) globe.show = false;
      (async () => {
        try {
          const tileset = await createGooglePhotorealistic3DTileset();
          if (!viewer.isDestroyed()) {
            viewer.scene.primitives.add(tileset);
            google3dTilesetRef.current = tileset;
            setGoogle3dReady(true);
          }
        } catch (err) {
          console.warn('Google 3D Tiles failed, staying on OSM.', err);
          if (globe) globe.show = true;
          applyOSM(viewer, theme);
        }
      })();
    } else if (mapTiles === 'osm') {
      // Remove Google 3D tileset (if present) and switch to OSM
      if (google3dTilesetRef.current) {
        try {
          viewer.scene.primitives.remove(google3dTilesetRef.current);
        } catch { /* already removed */ }
        google3dTilesetRef.current = null;
      }
      setGoogle3dReady(false);
      if (globe) globe.show = true;
      applyOSM(viewer, theme);
    }
  }, [mapTiles, google3dReady, theme]);

  return (
    <Viewer
      full
      ref={(e) => {
        if (e?.cesiumElement && e.cesiumElement !== viewerRef.current) {
          handleViewerReady(e.cesiumElement);
        }
      }}
      animation={false}
      baseLayerPicker={false}
      baseLayer={false as any}
      shouldAnimate={true}
      fullscreenButton={false}
      geocoder={false}
      homeButton={false}
      infoBox={false}
      navigationHelpButton={false}
      sceneModePicker={false}
      selectionIndicator={false}
      timeline={false}
      orderIndependentTranslucency={false}
      contextOptions={CONTEXT_OPTIONS}
    >
      <Scene backgroundColor={theme === 'light' ? SCENE_BG_COLOR_LIGHT : SCENE_BG_COLOR_DARK} />
      {/* Globe is always shown so its spherical geometry contributes to the
          depth buffer — this occludes billboards/labels on the far side of
          Earth. When Google 3D Tiles are active they render on top visually,
          but the globe still provides the depth sphere underneath. */}
      <Globe
        enableLighting={true}
        depthTestAgainstTerrain={true}
        baseColor={theme === 'light' ? Color.WHITE : Color.BLACK}
      />
      <Camera />
      <ShaderManager shaderMode={shaderMode} />
      <EntityClickHandler onTrackEntity={onTrackEntity} onCctvClick={onCctvClick} />
      {children}
    </Viewer>
  );
}
