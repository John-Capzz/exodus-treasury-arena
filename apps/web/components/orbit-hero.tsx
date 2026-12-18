import { OrbitalMap } from './orbital-map';

/** Landing illustration: the real topology only (no transfers are implied). */
export function OrbitHero() {
  return (
    <div className="card p-4 sm:p-6">
      <OrbitalMap title="ORBIT topology" />
    </div>
  );
}
