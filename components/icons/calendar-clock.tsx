import { Icon, type IconProps } from "./icon";

/** IconMCP "calendar-clock". */
export function CalendarClockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M7.25 13.75 L4.25 13.75 C3.145 13.75 2.25 12.855 2.25 11.75 L2.25 5.25 C2.25 4.145 3.145 3.25 4.25 3.25 L11.875 3.25 C12.911 3.25 13.75 4.089 13.75 5.125 L13.75 7" />
        <line x1="5.5" y1="1.75" x2="5.5" y2="4.5" />
        <line x1="10.5" y1="1.75" x2="10.5" y2="4.5" />
        <line x1="2.25" y1="7" x2="13.75" y2="7" />
        <circle cx="11.5" cy="11.5" r="2.75" />
        <path d="M11.5 11 L11.5 11.5 L12.75 11.5" />
      </g>
    </Icon>
  );
}
