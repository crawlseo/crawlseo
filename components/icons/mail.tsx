import { Icon, type IconProps } from "./icon";

/** IconMCP "mail". */
export function MailIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="2" y="3.25" width="12" height="9.5" rx="2" />
        <path d="M2.064 4.76 L8 9 L13.936 4.76" />
      </g>
    </Icon>
  );
}
