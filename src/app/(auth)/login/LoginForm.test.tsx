// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginForm } from './LoginForm';

const { push, refresh, signInWithPassword } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  signInWithPassword: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}));

vi.mock('@/lib/supabase/browser', () => ({
  createSupabaseBrowserClient: () => ({ auth: { signInWithPassword } }),
}));

describe('LoginForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(cleanup); // no vitest globals — RTL auto-cleanup cannot self-register

  it('renders Romanian labels and the submit button', () => {
    render(<LoginForm />);
    expect(screen.getByLabelText('Email')).not.toBeNull();
    expect(screen.getByLabelText('Parolă')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Intră în cont' })).not.toBeNull();
  });

  it('signs in and redirects to / on success', async () => {
    signInWithPassword.mockResolvedValue({ error: null });
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email'), 'cristina@example.ro');
    await userEvent.type(screen.getByLabelText('Parolă'), 'parola123');
    await userEvent.click(screen.getByRole('button', { name: 'Intră în cont' }));
    await waitFor(() => {
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: 'cristina@example.ro',
        password: 'parola123',
      });
      expect(push).toHaveBeenCalledWith('/');
    });
  });

  it('shows the Romanian error message on bad credentials and does not redirect', async () => {
    signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email'), 'cristina@example.ro');
    await userEvent.type(screen.getByLabelText('Parolă'), 'gresit');
    await userEvent.click(screen.getByRole('button', { name: 'Intră în cont' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Email sau parolă incorectă.');
    expect(push).not.toHaveBeenCalled();
  });
});
