import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';

describe('StatusBadge account variant', () => {
  it('renders the invited account label', () => {
    render(<StatusBadge variant="account" status="invited" />);

    expect(screen.getByText('Zaproszony')).toBeInTheDocument();
  });
});
