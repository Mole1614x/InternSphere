export default function GlassCard({ as: Element = 'section', className = '', children, ...props }) {
  return <Element className={`glass-card ${className}`} {...props}>{children}</Element>;
}
