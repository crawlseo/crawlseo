import { Icon, type IconProps } from "./icon";

/** IconMCP "download". */
export function DownloadIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <line x1="8" y1="2.25" x2="8" y2="9.25" />
        <path d="M4.75 6 L8 9.25 L11.25 6" />
        <path d="M2.5 10.5 L2.5 12 C2.5 12.828 3.172 13.5 4 13.5 L12 13.5 C12.828 13.5 13.5 12.828 13.5 12 L13.5 10.5" />
      </g>
    </Icon>
  );
}
