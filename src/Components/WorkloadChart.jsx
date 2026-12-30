import { useState } from 'react';

// A player's recent weeks: a bar for the points he scored and a line across it
// for what that week's workload was worth. One scale for both, since both are
// fantasy points.
//
// Tap a week to read it. The figures live in the caption rather than on every
// bar - eight pairs of numbers over eight bars is a table, badly laid out - and
// it opens on the latest week, so the caption is never empty.
const HEIGHT = 96;

const WorkloadChart = ({ weeks }) => {
    const [picked, setPicked] = useState(null);
    if (!weeks?.length) return null;

    const shown = weeks.find((week) => week.week === picked) ?? weeks[weeks.length - 1];
    const top = Math.max(10, ...weeks.flatMap((week) => [week.points, week.expected]));
    const height = (points) => Math.max(0, (points / top) * HEIGHT);

    return (
        <figure className="m-0 flex flex-col gap-2">
            <div className="text-ink-muted flex items-center gap-4 text-[11px]">
                <span className="flex items-center gap-1.5">
                    <span className="bg-ink-dim h-2.5 w-2.5 rounded-[2px]" />
                    Points
                </span>
                <span className="flex items-center gap-1.5">
                    <span className="bg-ink h-0.5 w-3.5 rounded-full" />
                    Workload worth
                </span>
            </div>
            <div className="border-line-mid flex items-end gap-1 border-b">
                {weeks.map((week) => {
                    const isShown = week.week === shown.week;
                    return (
                        <button
                            key={week.week}
                            type="button"
                            aria-pressed={isShown}
                            aria-label={`Week ${week.week}: ${week.points} points, workload worth ${week.expected}`}
                            onClick={() => setPicked(week.week)}
                            onMouseEnter={() => setPicked(week.week)}
                            className="relative flex min-w-0 flex-1 items-end justify-center"
                            style={{ height: HEIGHT + 6 }}
                        >
                            <span
                                className={`w-full max-w-6 rounded-t-[4px] ${isShown ? 'bg-ink-muted' : 'bg-ink-dim'}`}
                                style={{ height: height(week.points) }}
                            />
                            <span
                                className="bg-ink ring-raised absolute h-0.5 w-full max-w-8 rounded-full ring-2"
                                style={{ bottom: height(week.expected) - 1 }}
                            />
                        </button>
                    );
                })}
            </div>
            <div className="flex gap-1" aria-hidden="true">
                {weeks.map((week) => (
                    <span
                        key={week.week}
                        className={`min-w-0 flex-1 text-center font-mono text-[10px] tabular-nums ${
                            week.week === shown.week ? 'text-ink font-semibold' : 'text-ink-dim'
                        }`}
                    >
                        {week.week}
                    </span>
                ))}
            </div>
            <figcaption className="text-ink-muted text-[12px]">
                Week {shown.week} vs {shown.opponent}: {shown.points.toFixed(1)} points, workload worth{' '}
                {shown.expected.toFixed(1)}
            </figcaption>
        </figure>
    );
};

export default WorkloadChart;
