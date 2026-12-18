import { POSITION_LABELS } from '../statsUtil';
import type { ClubNotes } from './clubNotes';

const STATUS_LABEL = {
  starts: 'starts',
  bench: 'on the bench',
  out: 'not in the squad',
};

// Facts on each club of the round, for judging who replaces whom. No score uses them.
const ClubNotesPanel = ({ notes }: { notes: ClubNotes[] }) => (
  <details className="rounded border border-slate-200 bg-white p-2 text-xs">
    <summary className="cursor-pointer text-sm font-bold">
      Team notes: regular starters, kickers and missing usual starters
    </summary>
    <p className="mt-1 max-w-3xl text-slate-500">
      Kick points are conversions, penalties and drops. In the backtest, a
      stand-in kicker scored about two thirds of what the club usually kicks,
      more than his own average says. A stand-in at another position has not
      scored more than expected so far.
    </p>
    <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {notes.map((n) => (
        <div key={n.club} className="rounded border border-slate-100 p-2">
          <div className="font-semibold">{n.club}</div>
          {n.regulars && (
            <div
              title={`Regular: ${n.regulars.starts} or more starts in the club's ${n.regulars.matches} matches (half of them, at least 2)`}
            >
              Regular starters in the XV: {n.regulars.count}/{n.regulars.of}
            </div>
          )}
          <div>
            {n.kicker ? (
              <>
                Kicker: {n.kicker.name} ({STATUS_LABEL[n.kicker.status]},{' '}
                {n.kicker.perStart.toFixed(1)} a start; club{' '}
                {n.clubKickPerMatch.toFixed(1)} a match)
                {n.kicker.standIn && (
                  <>
                    {' '}
                    · kicks instead: {n.kicker.standIn.name} (
                    {n.kicker.standIn.perStart.toFixed(1)} a start)
                  </>
                )}
              </>
            ) : (
              'No kicks recorded'
            )}
          </div>
          {n.missing.map((m) => (
            <div key={m.position} className="text-amber-800">
              {POSITION_LABELS[m.position] ?? m.position}:{' '}
              {m.out
                .map(
                  (o) =>
                    `${o.name} (${o.starts} starts, ${o.average.toFixed(1)} avg, ${
                      o.onBench ? 'on the bench' : 'not in the squad'
                    })`,
                )
                .join(', ')}
              {m.instead.length > 0 &&
                `; in the XV: ${m.instead
                  .map(
                    (i) =>
                      `${i.name} (${i.starts} starts, ${i.average.toFixed(1)} avg)`,
                  )
                  .join(', ')}`}
            </div>
          ))}
          {n.missing.length === 0 && (
            <div className="text-slate-500">All usual starters are in the XV</div>
          )}
        </div>
      ))}
    </div>
  </details>
);

export default ClubNotesPanel;
