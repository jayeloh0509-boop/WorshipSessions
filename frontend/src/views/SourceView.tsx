import { BuildStatus } from '../components/BuildStatus';

export function SourceView({ navigate }: { navigate: (view: string) => void }) {
  return (
    <section className="about-page studio-page studio-about" aria-labelledby="source-title">
      <button className="btn btn-ghost btn-sm" onClick={() => navigate('browse')}>
        ← Back
      </button>
      <h1 id="source-title" className="about-title">Source &amp; license</h1>
      <div className="about-section">
        <p>WorshipSessions is an AGPL-3.0-licensed derivative of ChordVault by Rudy Samuel.</p>
        <p><a href="https://github.com/jayeloh0509-boop/WorshipSessions">WorshipSessions source repository</a></p>
        <p><a href="https://github.com/jayeloh0509-boop/WorshipSessions/archive/refs/heads/main.zip">Download WorshipSessions source code</a></p>
        <p><a href="https://github.com/rusahu/chordvault" target="_blank" rel="noreferrer">Upstream ChordVault project</a></p>
      </div>
      <BuildStatus />
    </section>
  );
}
