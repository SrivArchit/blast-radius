import {
  ResponsiveContainer,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Bar,
} from 'recharts';

// Same values as --accent, --muted and --border in styles.css (SVG attributes take
// plain colours). One series, so one colour and no legend.
const BAR_COLOR = '#2557d6';
const TEXT_COLOR = '#646b75';
const GRID_COLOR = '#d6d9de';

// Incidents per week (C7): one bar per week, zero-filled by the API, oldest first.
// weekStart is the week's Monday in UTC, 'YYYY-MM-DD'.
export default function IncidentsPerWeekChart({ data }) {
  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 24, left: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID_COLOR} strokeDasharray="3 3" />
          <XAxis
            dataKey="weekStart"
            tick={{ fill: TEXT_COLOR, fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: GRID_COLOR }}
            label={{
              value: 'Week starting (Monday, UTC)',
              position: 'insideBottom',
              offset: -16,
              fill: TEXT_COLOR,
              fontSize: 12,
            }}
          />
          <YAxis
            allowDecimals={false}
            width={36}
            tick={{ fill: TEXT_COLOR, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: '#f4f5f7' }}
            labelFormatter={(week) => `Week of ${week}`}
            formatter={(value) => [value, 'Incidents']}
          />
          <Bar dataKey="count" fill={BAR_COLOR} radius={[4, 4, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
