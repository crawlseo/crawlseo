import { Icon, type IconProps } from "./icon";

/** IconMCP "close". */
export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <line x1="3.75" y1="3.75" x2="12.25" y2="12.25" />
        <line x1="12.25" y1="3.75" x2="3.75" y2="12.25" />
      </g>
    </Icon>
  );
}
