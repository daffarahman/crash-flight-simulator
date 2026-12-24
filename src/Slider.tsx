type SliderProps = {
  label: string
  value: number
  min?: number
  max: number
  step?: number
  valueText: string
  onChange: (value: number) => void
}

export function Slider({ label, value, min = 0, max, step = 1, valueText, onChange }: SliderProps) {
  const fill = (value - min) / (max - min)
  return (
    <div className="slider">
      {fill > 0 && <div className="slider-fill" style={{ inlineSize: fill * 100 + '%' }} />}
      <input
        type="range"
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuetext={valueText}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
        onPointerUp={(e) => e.currentTarget.blur()}
      />
    </div>
  )
}
