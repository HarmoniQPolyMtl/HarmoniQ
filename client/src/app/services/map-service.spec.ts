import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import * as L from 'leaflet';
import { EMPTY } from 'rxjs';
import { InfraDetailService } from './infra-detail-service';
import { InfrastruturesService } from './infrastrutures-service';
import { MapLineService } from './map-line-service';
import { MapService } from './map-service';
import { ProtectedAreasService } from './protected-areas-service';

vi.mock('leaflet.markercluster', () => ({}));

describe('MapService basemap', () => {
  let service: MapService;
  let map: L.Map;
  let container: HTMLDivElement;
  const createInfra = vi.fn();
  const setImageSource = vi.fn<(url: string) => void>();
  const drawImage = vi.fn();
  const getImageData = vi.fn();

  function dropInfrastructure(type: string) {
    const event = new MouseEvent('drop', { clientX: 120, clientY: 120 });
    Object.defineProperty(event, 'dataTransfer', {
      value: { getData: () => `schema,${type}` },
    });
    container.dispatchEvent(event);
  }

  beforeEach(() => {
    createInfra.mockReset();
    setImageSource.mockReset();
    drawImage.mockReset();
    getImageData.mockReset();
    getImageData.mockReturnValue({ data: [170, 211, 223, 255] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
      getImageData,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(setImageSource);
    vi.stubGlobal('L', { markerClusterGroup: () => L.layerGroup() });

    const emptyInfras = signal([]);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: InfrastruturesService,
          useValue: {
            createInfra,
            infraToggled: EMPTY,
            selectedInfraGroup: signal(null),
            getInfrasSignalByType: () => emptyInfras,
          },
        },
        { provide: MapLineService, useValue: {} },
        { provide: ProtectedAreasService, useValue: {} },
        { provide: InfraDetailService, useValue: { selectedInfra: signal(null) } },
      ],
    });

    container = document.createElement('div');
    container.id = 'map';
    Object.defineProperties(container, {
      clientWidth: { value: 256 },
      clientHeight: { value: 256 },
    });
    document.body.append(container);
    service = TestBed.inject(MapService);
    map = service.createMap();
  });

  afterEach(() => {
    if (service?.map) service.destroyMap();
    container?.remove();
    document.querySelector('.hq-water-toast')?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('requests keyless tiles and displays the OpenStreetMap credit', () => {
    expect(setImageSource).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/),
    );

    const tile = container.querySelector<HTMLImageElement>('img.leaflet-tile');
    expect(tile?.crossOrigin).toBe('anonymous');
    expect(tile?.referrerPolicy).toBe('strict-origin-when-cross-origin');
    const credit = container.querySelector(
      '.leaflet-bottom.leaflet-left .leaflet-control-attribution',
    );
    expect(credit?.textContent).toBe('© OpenStreetMap contributors');
    expect(credit?.querySelector('a')?.href).toBe('https://www.openstreetmap.org/copyright');
  });

  it.each(['solaire', 'thermique', 'nucleaire'])('blocks %s drops on water', (type) => {
    dropInfrastructure(type);

    expect(createInfra).not.toHaveBeenCalled();
    expect(document.querySelector('.hq-water-toast')).toBeTruthy();
  });

  it('allows drops on land', () => {
    getImageData.mockReturnValue({ data: [242, 239, 233, 255] });
    dropInfrastructure('solaire');

    expect(createInfra).toHaveBeenCalledWith(
      'schema', 'solaire', expect.any(Number), expect.any(Number), false,
    );
  });

  it('marks wind drops on water as offshore using only the basemap tiles', () => {
    const basemapTile = container.querySelector('img.leaflet-tile')!;
    const overlay = L.tileLayer('https://example.com/{z}/{x}/{y}.png').addTo(map);
    const overlayTile = overlay.getContainer()!.querySelector('img.leaflet-tile')!;
    for (const tile of [basemapTile, overlayTile]) {
      Object.defineProperties(tile, {
        complete: { value: true },
        naturalWidth: { value: 256 },
      });
    }

    dropInfrastructure('eolienneparc');

    expect(drawImage.mock.calls.map(([tile]) => tile)).toEqual([basemapTile]);
    expect(createInfra).toHaveBeenCalledWith(
      'schema', 'eolienneparc', expect.any(Number), expect.any(Number), true,
    );
  });

  it('allows placement when the canvas is unreadable', () => {
    getImageData.mockImplementation(() => {
      throw new DOMException('The canvas cannot be read', 'SecurityError');
    });
    dropInfrastructure('thermique');

    expect(createInfra).toHaveBeenCalledWith(
      'schema', 'thermique', expect.any(Number), expect.any(Number), false,
    );
  });
});
