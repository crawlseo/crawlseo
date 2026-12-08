import { Icon, type IconProps } from "./icon";

/** IconMCP "plus". */
export function PlusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <line x1="8" y1="2.75" x2="8" y2="13.25" />
        <line x1="2.75" y1="8" x2="13.25" y2="8" />
      </g>
    </Icon>
  );
}
