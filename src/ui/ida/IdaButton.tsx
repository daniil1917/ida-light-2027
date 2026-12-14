import { Button, type ButtonProps } from '../fluid/button'

export function IdaButton({ className = '', variant = 'primary', ...props }: ButtonProps) {
  return <Button type="button" variant="ghost" className={`winter-glass glass-action ida-action w-full ${variant === 'primary' ? 'brand-action' : ''} ${className}`} {...props} />
}
