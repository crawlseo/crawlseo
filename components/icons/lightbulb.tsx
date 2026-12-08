import { Icon, type IconProps } from "./icon";

/** IconMCP "lightbulb". */
export function LightbulbIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M6.25 9.25 C6.25 8.6 5.8 8.1 5.25 7.6 C4.45 6.9 4 6.4 4 5.75 A4 4 0 0 1 12 5.75 C12 6.4 11.55 6.9 10.75 7.6 C10.2 8.1 9.75 8.6 9.75 9.25" />
        <line x1="6" y1="11.75" x2="10" y2="11.75" />
        <line x1="7" y1="14.25" x2="9" y2="14.25" />
      </g>
    </Icon>
  );
}
