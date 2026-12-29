import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Center } from '@astryxdesign/core/Center';
import { Divider } from '@astryxdesign/core/Divider';
import { Heading } from '@astryxdesign/core/Text';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/Stack';
import { Theme } from '@astryxdesign/core/theme';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

export type LoginProvider = { href: string; name: string };

export type LoginCopy = {
  brand: string;
  title: string;
  description: string;
  email: string;
  password: string;
  required: string;
  passwordOptional: string;
  passwordHint: string;
  loading: string;
  signIn: string;
  signUp: string;
  switchToSignUp: string;
  switchToSignIn: string;
  oauthHeading: string;
  support: string;
};

type LoginCardProps = {
  assetBase: string;
  copy: LoginCopy;
  providers: LoginProvider[];
  redirectTo?: string;
  signInUrl: string;
  signUpUrl: string;
};

const knownProviderIcons = new Set(['Apple', 'Discord', 'Github', 'Google']);
const contentStyle: CSSProperties = { width: '100%', maxWidth: 430 };

function ProviderIcon({ assetBase, name }: { assetBase: string; name: string }) {
  if (knownProviderIcons.has(name)) {
    return <img alt="" className="console-login-provider-icon" src={`${assetBase}/login/${name}.svg`} />;
  }

  return <span aria-hidden="true" className="console-login-provider-fallback">{name.slice(0, 1)}</span>;
}

export function LoginCard({ assetBase, copy, providers, redirectTo, signInUrl, signUpUrl }: LoginCardProps) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isPending, setIsPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    const form = formRef.current;
    if (!form) return;

    htmx?.process(form);
    const onBeforeRequest = () => setIsPending(true);
    const onAfterRequest = () => setIsPending(false);
    form.addEventListener('htmx:beforeRequest', onBeforeRequest);
    form.addEventListener('htmx:afterRequest', onAfterRequest);
    return () => {
      form.removeEventListener('htmx:beforeRequest', onBeforeRequest);
      form.removeEventListener('htmx:afterRequest', onAfterRequest);
    };
  }, [mode]);

  const locale = document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR';
  const overrides = locale === 'fa-IR'
    ? {
        'fa-IR': {
          '@astryx.field.required': copy.required,
          '@astryx.field.optional': copy.passwordOptional,
          '@astryx.button.loading': copy.loading,
        },
      }
    : undefined;

  return (
    <InternationalizationProvider
      dir={locale === 'fa-IR' ? 'rtl' : 'ltr'}
      locale={locale}
      overrides={overrides}
    >
      <Theme mode="system" theme={neutralTheme}>
        <Center axis="both" className="console-login-screen" padding={6} role="main">
        <VStack gap={4} hAlign="center" style={contentStyle}>
          <VStack gap={2} hAlign="center">
            <img
              alt=""
              className="console-login-brand-mark"
              height={48}
              src={`${assetBase}/hambaft-console-mark.svg`}
              width={48}
            />
            <Text size="sm" type="supporting" weight="semibold">{copy.brand}</Text>
          </VStack>

          <Card className="console-login-card" elevation="low" padding={8} width="100%">
            <VStack gap={4} hAlign="stretch">
              <VStack gap={1} hAlign="center">
                <Heading accessibilityLevel={1} level={2}>{copy.title}</Heading>
                <Text color="secondary" justify="center" size="sm" type="body">{copy.description}</Text>
              </VStack>

              <form
                className="console-login-form"
                hx-post={mode === 'sign-in' ? signInUrl : signUpUrl}
                hx-target="#none"
                method="post"
                ref={formRef}
              >
                {redirectTo && <input name="redirect_to" type="hidden" value={redirectTo} />}
                <VStack gap={3} hAlign="stretch">
                  <TextInput
                    autoCapitalize="none"
                    autoComplete="email"
                    hasAutoCorrect={false}
                    htmlName="email"
                    inputMode="email"
                    isRequired
                    label={copy.email}
                    onChange={setEmail}
                    size="lg"
                    type="email"
                    value={email}
                    width="100%"
                  />
                  <TextInput
                    autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                    description={copy.passwordHint}
                    htmlName="password"
                    isOptional
                    label={copy.password}
                    onChange={setPassword}
                    size="lg"
                    type="password"
                    value={password}
                    width="100%"
                  />
                  <Button
                    isLoading={isPending}
                    label={mode === 'sign-in' ? copy.signIn : copy.signUp}
                    size="lg"
                    type="submit"
                    variant="primary"
                    width="100%"
                  />
                </VStack>
              </form>

              <Button
                label={mode === 'sign-in' ? copy.switchToSignUp : copy.switchToSignIn}
                onClick={() => setMode((current) => current === 'sign-in' ? 'sign-up' : 'sign-in')}
                size="md"
                type="button"
                variant="ghost"
                width="100%"
              />

              {providers.length > 0 && (
                <>
                  <Divider label={copy.oauthHeading} />
                  <VStack gap={2} hAlign="stretch">
                    {providers.map((provider) => (
                      <Button
                        href={provider.href}
                        icon={<ProviderIcon assetBase={assetBase} name={provider.name} />}
                        key={`${provider.name}:${provider.href}`}
                        label={provider.name}
                        size="lg"
                        variant="secondary"
                        width="100%"
                      />
                    ))}
                  </VStack>
                </>
              )}
            </VStack>
          </Card>

          <Text color="secondary" justify="center" size="sm" type="supporting">{copy.support}</Text>
        </VStack>
        </Center>
      </Theme>
    </InternationalizationProvider>
  );
}
