import type { ReactNode } from 'react'
import { ExternalLink, MountainSnow, Plane } from 'lucide-react'
import { aircraftFile, aircraft, models } from './aircraft'
import { canaries, engadin, france } from './downloads'
import './credits.css'

// Keep attribution for the original models separate from simulator names.
const originals = {
  '777': {
    author: '1883',
    url: 'https://sketchfab.com/3d-models/boeing-777-df830e5199634ae2955bf5b618ba6ab3',
    changes: 'Applied white paint, fitted glazing and separated the controls, gear, fans and breakable sections.',
  },
  '787': {
    author: 'brun.donizet',
    url: 'https://sketchfab.com/3d-models/boeing-787-af459757048a46c7a7b654c00e56f6d3',
    changes: 'Applied white paint, fitted glazing and separated the controls, gear, fans and breakable sections.',
  },
  '175': {
    author: 'car66254',
    url: 'https://sketchfab.com/3d-models/klm-cityhopper-embraer-erj-175-b9775b02756b4eadab7c01f680eab3e7',
    changes: 'Applied white paint, fitted glazing and separated the controls, gear, fans and breakable sections.',
  },
  '320': {
    author: '1883',
    url: 'https://sketchfab.com/3d-models/airbus-a320-a2c04f6f5d4f45dba699b8ffd4a62c47',
    changes: 'Applied white paint, fitted glazing and separated the controls, gear, fans and breakable sections.',
  },
  '10': {
    author: 'manilov.ap',
    url: 'https://sketchfab.com/3d-models/dc10-fcda28a98361469f8a90f40a1b68e325',
    changes: 'Applied white paint, fitted glazing and separated the controls, gear, fans and breakable sections.',
  },
  '330': {
    author: 'Dave Love SketchFab',
    url: 'https://sketchfab.com/3d-models/vietnam-airlines-airbus-a330-200-32412796194a4b879ed3a8abbf71e43d',
    changes: 'Repainted the model and animated the controls, fans and landing gear.',
  },
  '380': {
    author: 'Brout',
    url: 'https://sketchfab.com/3d-models/airbus-a380-98d21f9c8104445f814cef47ef992889',
    changes: 'Added windows on both decks, moving controls and detachable engines.',
  },
  '747': {
    author: 'LB&SCR E2',
    url: 'https://sketchfab.com/3d-models/pan-am-747-100-n657pa-texturing-fixed-f8ba48e2af5542c785a521155bb6f091',
    changes: 'Replaced the windows and split the airframe into deformable sections.',
  },
  '757': {
    author: '1883',
    url: 'https://sketchfab.com/3d-models/boeing-757-77f0d3a4db5e4090a04f0daa2e09cdcc',
    changes: 'Removed the livery and added moving controls, landing gear and breakable sections.',
  },
  '172': {
    author: 'Meee',
    url: 'https://sketchfab.com/3d-models/cessna-172-wip-731b2971c64d42fd9205bb8324f37dc3',
    changes: 'Rescaled the model and animated the propeller, gear and control surfaces.',
  },
}

const ccBy = 'https://creativecommons.org/licenses/by/4.0/'
const sentinel = 'https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice'
const worldDem =
  'https://dataspace.copernicus.eu/sites/default/files/media/files/2025-06/copernicus_contributing_mission_data_access_v2_cop_dem_licenses.pdf#page=22'

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

function Credit({ name, preview, children }: { name: string; preview: string; children: ReactNode }) {
  return (
    <article>
      <img src={'/preview-' + preview} alt="" draggable={false} />
      <div>
        <h4>{name}</h4>
        {children}
      </div>
    </article>
  )
}

function AlpineElevation() {
  return (
    <p>
      Regional elevation from{' '}
      <Link href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain Tiles</Link> (Copernicus EU-DEM
      and USGS).{' '}
      <Link href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Data terms</Link>
    </p>
  )
}

export function Credits() {
  return (
    <div className="credit-list">
      <section>
        <h3>
          <MountainSnow /> Terrain
        </h3>
        <Credit name={engadin.label} preview="LSZS.jpg">
          <p>
            Samedan and Engadin imagery, elevation and buildings ©swisstopo.{' '}
            <Link href="https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices">
              Open data terms
            </Link>
          </p>
          <p>
            Contains modified Copernicus Sentinel data 2025. <Link href={sentinel}>Sentinel terms</Link>
          </p>
          <AlpineElevation />
        </Credit>
        <Credit name={france.label} preview="LFLJ.jpg">
          <p>
            <Link href="https://geoservices.ign.fr/bdortho">Aerial photography</Link> of Chambéry and
            Courchevel © IGN France and partners.{' '}
            <Link href="https://www.data.gouv.fr/pages/legal/licences/etalab-2-0">Open Licence 2.0</Link>
          </p>
          <AlpineElevation />
        </Credit>
        <Credit name={canaries.label} preview="canaries.jpg">
          <p>
            Work derived from{' '}
            <Link href="https://pnt.ign.es/visualizadores-y-servicios-web">Sentinel-2 and PNOA imagery</Link>{' '}
            via IGN Spain and partners, retrieved 23 Dec 2026. <Link href={ccBy}>CC BY 4.0</Link> scne.es
          </p>
          <p>
            Contains modified Copernicus Sentinel data. <Link href={sentinel}>Sentinel terms</Link>
          </p>
          <p>
            Elevation and coastlines from Copernicus WorldDEM-30 © DLR and Airbus Defence and Space.{' '}
            <Link href={worldDem}>GLO-30 license</Link>
          </p>
        </Credit>
      </section>
      <section className="aircraft-credits">
        <h3>
          <Plane /> Aircraft
        </h3>
        {models.map((model) => {
          const { author, url, changes } = originals[model]
          return (
            <Credit key={model} name={aircraft[model].name} preview={aircraftFile(model) + '.png'}>
              <p>
                <strong>{author}</strong> · <Link href={ccBy}>CC BY 4.0</Link>
              </p>
              <p>
                <Link href={url}>Original model</Link> · {changes}
              </p>
            </Credit>
          )
        })}
      </section>
      <footer>
        <Link href="/credits.txt">
          Full credits and sources <ExternalLink />
        </Link>
      </footer>
    </div>
  )
}
