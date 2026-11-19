import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi, queryKeys } from '../../lib/api';

export function useMe() {
  return useQuery({ queryKey: queryKeys.me, queryFn: () => authApi.me(), staleTime: 5 * 60_000 });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.login,
    onSuccess: (user) => qc.setQueryData(queryKeys.me, user),
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.register,
    onSuccess: (user) => qc.setQueryData(queryKeys.me, user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.logout,
    onSettled: () => {
      qc.setQueryData(queryKeys.me, null);
      // Drop any recruiter data still cached.
      qc.removeQueries({ queryKey: queryKeys.jobs });
      qc.removeQueries({ queryKey: ['applications'] });
    },
  });
}

/** Only allow same-site relative redirects after login. */
export function safeNext(next: string | null): string {
  return next?.startsWith('/recruiter') && !next.startsWith('//') ? next : '/recruiter/jobs';
}
