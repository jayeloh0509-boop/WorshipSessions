import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditorPreview } from '../EditorPreview';

it('clears Nashville numbers when a draft loses its key', async () => {
  const {rerender} = render(<EditorPreview studio debounceMs={0} content={'{key: G}\n[G]My song'} />);
  const numbers = screen.getByRole('button', {name:'Nashville numbers'});
  fireEvent.click(numbers);
  expect(numbers).toHaveAttribute('aria-pressed','true');
  rerender(<EditorPreview studio debounceMs={0} content="[G]My song" />);
  await waitFor(()=>expect(numbers).toBeDisabled());
  expect(numbers).toHaveAttribute('aria-pressed','false');
});
