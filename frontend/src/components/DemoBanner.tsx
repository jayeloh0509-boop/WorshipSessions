import { useDemo } from '../context/DemoContext';

export function DemoBanner() {
  const { demoMode } = useDemo();
  if (!demoMode) return null;

  return <div className="demo-banner">Demo instance &middot; Changes are temporary</div>;
}
