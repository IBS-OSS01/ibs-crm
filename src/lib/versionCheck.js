// Tells the running app when a newer build has been deployed, so it can prompt the person to refresh
// instead of silently staying on stale code for days (PWA/installed tabs are long-lived and never reload
// on their own). Checked once on load and then once every 24h for as long as the tab stays open — frequent
// enough to catch same-day releases, cheap enough (one tiny JSON fetch) not to matter if it runs more often.
import { APP_VERSION } from '../version.js'

const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000

async function fetchDeployedVersion() {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return null
    const data = await res.json()
    return Number(data?.version) || null
  } catch {
    return null   // offline, or the file hasn't propagated yet — just try again next cycle
  }
}

// onNewVersion(deployedVersion) is called at most once per deployed version (won't re-fire every interval
// for a version the person has already been told about and chose to keep working past).
export function watchForNewVersion(onNewVersion) {
  let dismissedVersion = 0
  let stopped = false

  const check = async () => {
    const deployed = await fetchDeployedVersion()
    if (stopped || !deployed) return
    if (deployed > APP_VERSION && deployed !== dismissedVersion) onNewVersion(deployed)
  }

  check()
  const timer = setInterval(check, CHECK_INTERVAL_MS)

  return {
    dismiss: (version) => { dismissedVersion = version },
    stop: () => { stopped = true; clearInterval(timer) },
  }
}
