import { useToastState } from '../context/ToastContext';

export function Toast() {
  const { message, type, visible } = useToastState();
  const className = ['show', type].filter(Boolean).join(' ');

  return (
    <div id="toast" role="status" aria-atomic="true" className={visible ? className : ''}>
      {visible ? message : ''}
    </div>
  );
}
