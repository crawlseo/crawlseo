import { Icon, type IconProps } from "./icon";

/** IconMCP "circle-dashed". */
export function CircleDashedIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M13.88 9.196 A6 6 0 0 1 13.003 11.312" />
        <path d="M11.312 13.003 A6 6 0 0 1 9.196 13.88" />
        <path d="M6.804 13.88 A6 6 0 0 1 4.688 13.003" />
        <path d="M2.997 11.312 A6 6 0 0 1 2.12 9.196" />
        <path d="M2.12 6.804 A6 6 0 0 1 2.997 4.688" />
        <path d="M4.688 2.997 A6 6 0 0 1 6.804 2.12" />
        <path d="M9.196 2.12 A6 6 0 0 1 11.312 2.997" />
        <path d="M13.003 4.688 A6 6 0 0 1 13.88 6.804" />
      </g>
    </Icon>
  );
}
