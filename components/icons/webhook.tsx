import { Icon, type IconProps } from "./icon";

/** IconMCP "webhook". */
export function WebhookIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <circle cx="8" cy="3.75" r="1.75" />
        <circle cx="12.375" cy="11.25" r="1.75" />
        <circle cx="3.625" cy="11.25" r="1.75" />
        <path d="M9.724 3.919 A5 5 0 0 1 13.041 9.637" />
        <path d="M11.375 12.625 A5 5 0 0 1 4.665 12.647" />
        <path d="M2.958 9.653 A5 5 0 0 1 6.27 3.923" />
      </g>
    </Icon>
  );
}
