import { Icon, type IconProps } from "./icon";

/** IconMCP "trash". */
export function TrashIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M3.5 4.25 L4.105 11.907 C4.187 12.948 5.055 13.75 6.098 13.75 L9.902 13.75 C10.945 13.75 11.813 12.948 11.895 11.907 L12.5 4.25" />
        <line x1="2.25" y1="4.25" x2="13.75" y2="4.25" />
        <path d="M6 4.25 L6 3.25 C6 2.698 6.448 2.25 7 2.25 L9 2.25 C9.552 2.25 10 2.698 10 3.25 L10 4.25" />
        <line x1="6.75" y1="7" x2="6.75" y2="11" />
        <line x1="9.25" y1="7" x2="9.25" y2="11" />
      </g>
    </Icon>
  );
}
