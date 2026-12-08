import { Icon, type IconProps } from "./icon";

/** IconMCP "circle-check". */
export function CircleCheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <circle cx="8" cy="8" r="6" />
        <path d="M5.25 8.25 L7.25 10.25 L10.75 6.25" />
      </g>
    </Icon>
  );
}
