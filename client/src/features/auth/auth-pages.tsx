import { loginSchema, registerSchema } from '@screener/shared';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { Alert, Button, Card, Field, Input, LoadingBlock } from '../../components/ui';
import { ApiError, fieldErrors } from '../../lib/api-client';
import { validate } from '../../lib/form';
import { safeNext, useLogin, useMe, useRegister } from './use-auth';

function useRedirectIfLoggedIn() {
  const me = useMe();
  const [params] = useSearchParams();
  return { me, next: safeNext(params.get('next')) };
}

export function LoginPage() {
  const { me, next } = useRedirectIfLoggedIn();
  const login = useLogin();
  const navigate = useNavigate();
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (me.isPending) return <LoadingBlock />;
  if (me.data) return <Navigate to={next} replace />;

  const onSubmit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const v = validate(loginSchema, values);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    login.mutate(v.data, { onSuccess: () => void navigate(next, { replace: true }) });
  };

  const serverError =
    login.error instanceof ApiError && login.error.status === 401
      ? 'Invalid email or password.'
      : login.error?.message;

  return (
    <Card>
      <h1 className="text-xl font-semibold">Recruiter log in</h1>
      <form className="mt-5 space-y-4" onSubmit={onSubmit} noValidate>
        {serverError && <Alert>{serverError}</Alert>}
        <Field id="email" label="Email" error={errors.email}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(e) => setValues({ ...values, email: e.target.value })}
          />
        </Field>
        <Field id="password" label="Password" error={errors.password}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            value={values.password}
            onChange={(e) => setValues({ ...values, password: e.target.value })}
          />
        </Field>
        <Button type="submit" className="w-full" loading={login.isPending}>
          Log in
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        New here?{' '}
        <Link className="font-medium text-indigo-600 hover:underline" to="/recruiter/register">
          Create a recruiter account
        </Link>
      </p>
    </Card>
  );
}

export function RegisterPage() {
  const { me, next } = useRedirectIfLoggedIn();
  const register = useRegister();
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (me.isPending) return <LoadingBlock />;
  if (me.data) return <Navigate to={next} replace />;

  const onSubmit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const v = validate(registerSchema, values);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    register.mutate(v.data, {
      onSuccess: () => void navigate('/recruiter/jobs', { replace: true }),
      onError: (err) => setErrors(fieldErrors(err)),
    });
  };

  const serverError =
    register.error && Object.keys(fieldErrors(register.error)).length === 0
      ? register.error.message
      : undefined;

  return (
    <Card>
      <h1 className="text-xl font-semibold">Create a recruiter account</h1>
      <form className="mt-5 space-y-4" onSubmit={onSubmit} noValidate>
        {serverError && <Alert>{serverError}</Alert>}
        <Field id="name" label="Your name" error={errors.name}>
          <Input
            id="name"
            autoComplete="name"
            value={values.name}
            onChange={(e) => setValues({ ...values, name: e.target.value })}
          />
        </Field>
        <Field id="email" label="Work email" error={errors.email}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(e) => setValues({ ...values, email: e.target.value })}
          />
        </Field>
        <Field id="password" label="Password" error={errors.password} hint="At least 8 characters.">
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            value={values.password}
            onChange={(e) => setValues({ ...values, password: e.target.value })}
          />
        </Field>
        <Button type="submit" className="w-full" loading={register.isPending}>
          Create account
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link className="font-medium text-indigo-600 hover:underline" to="/recruiter/login">
          Log in
        </Link>
      </p>
    </Card>
  );
}
