import '../styles/signature-system.css';
import '../styles/signature-utilities.css';
interface ToolsViewProps {
  navigate: (view: string) => void;
}

interface ToolDef {
  view: string;
  title: string;
  desc: string;
  cue: string;
}

const TOOL_GROUPS: { heading: string; tools: ToolDef[] }[] = [
  {
    heading: 'Key & Transpose',
    tools: [
      {
        view: 'tools-key-finder',
        title: 'Song Key Finder',
        desc: 'Paste chords or a chart to identify the likely key.',
        cue: 'G · D · Em',
      },
      {
        view: 'tools-transpose',
        title: 'Transpose Calculator',
        desc: 'Change key or shift by semitones without moving the lyrics.',
        cue: 'C → D',
      },
      {
        view: 'tools-capo',
        title: 'Capo Chart Pro',
        desc: 'Choose a fret and chord shapes for your sounding key.',
        cue: 'II',
      },
    ],
  },
  {
    heading: 'Theory & Arrangement',
    tools: [
      {
        view: 'tools-nashville',
        title: 'Nashville Number Converter',
        desc: 'Convert chords to numbers or numbers back to chords.',
        cue: '1 · 4 · 5',
      },
      {
        view: 'tools-relative',
        title: 'Relative Key Finder',
        desc: 'Find the matching major or minor key.',
        cue: 'C / Am',
      },
      {
        view: 'tools-diatonic',
        title: 'Diatonic Chord Finder',
        desc: 'See the seven chords in a key and try common progressions.',
        cue: 'I – vii°',
      },
    ],
  },
];

export function ToolsView({ navigate }: ToolsViewProps) {
  return (
    <div className="tools-page studio-page studio-tools sig-utilities sig-launcher">
      <header className="studio-page-heading">
        <p className="studio-eyebrow">YOUR WORKSPACE</p>
        <h1 className="tools-title">Tools</h1>
        <p className="tools-subtitle">Find your key. Shape your arrangement. Keep the music moving.</p>
      </header>
      {TOOL_GROUPS.map((group) => (
        <section key={group.heading} className="tool-launch-section">
          <h2 className="tool-launch-heading">{group.heading}</h2>
          <div className="tool-launch-grid">
            {group.tools.map((t) => (
              <button
                key={t.view}
                type="button"
                className="tool-launch-card sig-surface"
                aria-labelledby={t.view}
                aria-describedby={`${t.view}-desc`}
                onClick={() => navigate(t.view)}
              >
                <span className="sig-tool-cue" aria-hidden="true">
                  {t.cue}
                </span>
                <span id={t.view} className="tool-launch-title">
                  {t.title}
                </span>
                <span id={`${t.view}-desc`} className="tool-launch-desc">
                  {t.desc}
                </span>
                <span className="tool-launch-cta" aria-hidden="true">
                  &#8594;
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
