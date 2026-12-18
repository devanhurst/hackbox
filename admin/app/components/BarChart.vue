<script setup lang="ts">
// A small dependency-free SVG bar chart: one series, or several stacked.
// Hover shows a per-bar tooltip; a toggle swaps in a table view of the same
// numbers. Clicking a bar emits `select` with its index (the overview uses it
// to drill into the rooms list for that bucket).
export interface BarSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

const props = withDefaults(
  defineProps<{
    title: string;
    description?: string;
    labels: string[]; // full label per bar (tooltip + table)
    axisLabels?: string[]; // short label per bar for the x axis
    series: BarSeries[];
    height?: number;
    // Bars before this index have no data (e.g. messages past retention): they
    // are drawn as a hatched band and say so in the tooltip.
    missingBefore?: number;
    missingLabel?: string;
    clickable?: boolean;
  }>(),
  { height: 160, missingBefore: 0, missingLabel: "no data", clickable: false, description: "" },
);
const emit = defineEmits<{ select: [number] }>();

const showTable = ref(false);
function toggleTable() {
  showTable.value = !showTable.value;
}
const hover = ref<number | null>(null);

const root = ref<HTMLElement | null>(null);
const width = ref(600);
let observer: ResizeObserver | null = null;
onMounted(() => {
  if (!root.value) return;
  width.value = root.value.clientWidth;
  observer = new ResizeObserver(([entry]) => {
    if (entry) width.value = entry.contentRect.width;
  });
  observer.observe(root.value);
});
onBeforeUnmount(() => observer?.disconnect());

const M = { top: 8, right: 4, bottom: 22, left: 40 };
const n = computed(() => props.labels.length);
const plotW = computed(() => Math.max(10, width.value - M.left - M.right));
const plotH = computed(() => props.height - M.top - M.bottom);
const band = computed(() => (n.value ? plotW.value / n.value : plotW.value));
// Thin bars with a surface gap; dense series (hourly) fall back to a 2px gap.
const barW = computed(() => {
  const b = band.value;
  if (b > 12) return Math.min(b * 0.72, 56);
  return b > 4 ? b - 2 : Math.max(1, b);
});

const totals = computed(() =>
  props.labels.map((_, i) => props.series.reduce((s, ser) => s + (ser.values[i] ?? 0), 0)),
);

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * pow) return m * pow;
  return 10 * pow;
}
const yMax = computed(() => niceMax(Math.max(0, ...totals.value)));
const ticks = computed(() => [0, yMax.value / 2, yMax.value]);
const y = (v: number) => M.top + plotH.value - (v / yMax.value) * plotH.value;

// Stacked segments, bottom-up in series order. Only the top segment of each
// bar gets the rounded data-end.
const segments = computed(() => {
  const out: { i: number; key: string; color: string; d: string }[] = [];
  for (let i = 0; i < n.value; i++) {
    let base = 0;
    const visible = props.series.filter((s) => (s.values[i] ?? 0) > 0);
    for (const s of visible) {
      const v = s.values[i] ?? 0;
      const x = M.left + i * band.value + (band.value - barW.value) / 2;
      const y0 = y(base);
      const y1 = y(base + v);
      const top = s === visible[visible.length - 1];
      out.push({ i, key: s.key, color: s.color, d: barPath(x, y1, barW.value, y0 - y1, top) });
      base += v;
    }
  }
  return out;
});

function barPath(x: number, yTop: number, w: number, h: number, rounded: boolean): string {
  // 1px surface gap between stacked segments.
  const hh = Math.max(0.5, rounded ? h : h - 1);
  const yy = rounded ? yTop : yTop + 1;
  const r = rounded ? Math.min(4, w / 2, hh) : 0;
  if (!r) return `M${x},${yy}h${w}v${hh}h${-w}Z`;
  return `M${x},${yy + hh}V${yy + r}Q${x},${yy} ${x + r},${yy}H${x + w - r}Q${x + w},${yy} ${x + w},${yy + r}V${yy + hh}Z`;
}

const xLabels = computed(() => {
  const labels = props.axisLabels ?? props.labels;
  const maxLabels = Math.max(2, Math.floor(plotW.value / 56));
  const step = Math.max(1, Math.ceil(n.value / maxLabels));
  const out: { x: number; text: string }[] = [];
  for (let i = 0; i < n.value; i += step) {
    out.push({ x: M.left + i * band.value + band.value / 2, text: labels[i] ?? "" });
  }
  return out;
});

// The tooltip sits beside the hovered column (left of it in the right half)
// so it never covers the bar it describes.
const tooltip = computed(() => {
  const i = hover.value;
  if (i == null) return null;
  const x = M.left + i * band.value;
  const right = x + band.value / 2 > width.value / 2;
  return {
    style: right ? { right: `${width.value - x + 6}px` } : { left: `${x + band.value + 6}px` },
    label: props.labels[i],
    missing: i < props.missingBefore,
    rows: props.series.map((s) => ({ label: s.label, color: s.color, value: s.values[i] ?? 0 })),
    total: totals.value[i] ?? 0,
  };
});

function onSelect(i: number) {
  if (props.clickable && i >= props.missingBefore) emit("select", i);
}

function fmtTick(v: number): string {
  return v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(v);
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="text-sm font-semibold text-highlighted">{{ title }}</h3>
        <p v-if="description" class="text-xs text-muted">{{ description }}</p>
      </div>
      <div class="flex items-center gap-3">
        <div v-if="series.length > 1" class="flex flex-wrap items-center gap-3 text-xs text-muted">
          <span v-for="s in series" :key="s.key" class="flex items-center gap-1.5">
            <span class="inline-block size-2.5 rounded-sm" :style="{ background: s.color }" />
            {{ s.label }}
          </span>
        </div>
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          :icon="showTable ? 'i-lucide-chart-column' : 'i-lucide-table'"
          :aria-label="showTable ? 'Show chart' : 'Show table'"
          @click="toggleTable"
        />
      </div>
    </div>

    <div v-if="showTable" class="max-h-72 overflow-auto">
      <table class="w-full text-xs tabular-nums">
        <thead class="sticky top-0 bg-default text-muted">
          <tr>
            <th class="py-1 pr-3 text-left font-medium"></th>
            <th v-for="s in series" :key="s.key" class="py-1 pr-3 text-right font-medium">
              {{ s.label }}
            </th>
            <th v-if="series.length > 1" class="py-1 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(label, i) in labels" :key="i" class="border-t border-default">
            <td class="py-1 pr-3 text-muted">{{ label }}</td>
            <td v-for="s in series" :key="s.key" class="py-1 pr-3 text-right">
              {{ i < missingBefore ? "—" : (s.values[i] ?? 0).toLocaleString() }}
            </td>
            <td v-if="series.length > 1" class="py-1 text-right">
              {{ i < missingBefore ? "—" : totals[i]!.toLocaleString() }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-show="!showTable" ref="root" class="relative" @mouseleave="hover = null">
      <svg
        :width="width"
        :height="height"
        class="block overflow-visible"
        role="img"
        :aria-label="title"
      >
        <defs>
          <pattern
            :id="`hatch-${title.replace(/\W/g, '')}`"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" stroke-width="1.5" />
          </pattern>
        </defs>

        <g class="text-[10px]" fill="currentColor">
          <template v-for="t in ticks" :key="t">
            <line
              :x1="M.left"
              :x2="M.left + plotW"
              :y1="y(t)"
              :y2="y(t)"
              class="stroke-(--ui-border)"
              :stroke-dasharray="t === 0 ? undefined : '2 3'"
            />
            <text
              :x="M.left - 6"
              :y="y(t)"
              dy="0.32em"
              text-anchor="end"
              class="fill-(--ui-text-muted)"
            >
              {{ fmtTick(t) }}
            </text>
          </template>
          <text
            v-for="l in xLabels"
            :key="l.x"
            :x="l.x"
            :y="height - 6"
            text-anchor="middle"
            class="fill-(--ui-text-muted)"
          >
            {{ l.text }}
          </text>
        </g>

        <rect
          v-if="missingBefore > 0"
          :x="M.left"
          :y="M.top"
          :width="Math.min(missingBefore, n) * band"
          :height="plotH"
          :fill="`url(#hatch-${title.replace(/\W/g, '')})`"
          class="text-(--ui-border)"
        />

        <rect
          v-if="hover != null"
          :x="M.left + hover * band"
          :y="M.top"
          :width="band"
          :height="plotH"
          class="fill-(--ui-bg-elevated)"
        />

        <path v-for="(s, k) in segments" :key="k" :d="s.d" :fill="s.color" />

        <!-- Hit targets: the full column, wider than the bar itself. -->
        <rect
          v-for="(_, i) in labels"
          :key="`hit-${i}`"
          :x="M.left + i * band"
          :y="M.top"
          :width="band"
          :height="plotH"
          fill="transparent"
          :class="clickable && i >= missingBefore ? 'cursor-pointer' : ''"
          @mouseenter="hover = i"
          @click="onSelect(i)"
        />
      </svg>

      <div
        v-if="tooltip"
        class="pointer-events-none absolute top-0 z-10 min-w-36 rounded-md border border-default bg-default px-2.5 py-1.5 text-xs shadow-lg"
        :style="tooltip.style"
      >
        <div class="mb-1 font-medium text-highlighted">{{ tooltip.label }}</div>
        <div v-if="tooltip.missing" class="text-muted">{{ missingLabel }}</div>
        <template v-else>
          <div
            v-for="r in tooltip.rows"
            :key="r.label"
            class="flex items-center justify-between gap-3"
          >
            <span class="flex items-center gap-1.5 text-muted">
              <span class="inline-block size-2 rounded-sm" :style="{ background: r.color }" />
              {{ r.label }}
            </span>
            <span class="tabular-nums text-highlighted">{{ r.value.toLocaleString() }}</span>
          </div>
          <div
            v-if="tooltip.rows.length > 1"
            class="mt-1 flex justify-between gap-3 border-t border-default pt-1"
          >
            <span class="text-muted">Total</span>
            <span class="tabular-nums text-highlighted">{{ tooltip.total.toLocaleString() }}</span>
          </div>
          <div v-if="clickable" class="mt-1 text-[10px] text-dimmed">Click to list these rooms</div>
        </template>
      </div>
    </div>
  </div>
</template>
