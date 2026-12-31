import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Portal, TextField, Tooltip } from '@mui/material';
import Box from '@mui/material/Box';
import { PopoverProps } from '@mui/material/Popover';
import * as React from 'react';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';

import { ReactComponent as BugIcon } from '@/assets/icons/bug.svg';
import { ReactComponent as FeedbackIcon } from '@/assets/icons/feedback.svg';
import { ReactComponent as SupportIcon } from '@/assets/icons/help.svg';
import { ReactComponent as DocumentationIcon } from '@/assets/icons/help_&_documentation.svg';
import { ReactComponent as MoonIcon } from '@/assets/icons/moon.svg';
import { ReactComponent as WhatsNewIcon } from '@/assets/icons/star.svg';
import { ReactComponent as SunIcon } from '@/assets/icons/sun.svg';
import { ReactComponent as TemplateIcon } from '@/assets/icons/template.svg';
import { ReactComponent as WebsiteIcon } from '@/assets/icons/earth.svg';
import { notify } from '@/components/_shared/notify';
import { Popover } from '@/components/_shared/popover';
import { ThemeModeContext } from '@/components/main/useAppThemeMode';
import { defaultConfig } from '@/components/main/app.hooks';
import { getTokenParsed } from '@/application/session/token';
import {
  readMySupportTicket,
  readMySupportTickets,
  replyToMySupportTicket,
  submitBugReport as createBugReport,
  type UserSupportTicket,
  type UserSupportTicketDetail,
} from '@/components/_shared/help/support-ticket';
import { copyTextToClipboard } from '@/utils/copy';
import { getConfigValue } from '@/utils/runtime-config';

const popoverProps: Partial<PopoverProps> = {
  anchorOrigin: {
    vertical: 'top',
    horizontal: 'right',
  },
  transformOrigin: {
    vertical: 'bottom',
    horizontal: 'right',
  },
};

export default function Help() {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const [reportOpen, setReportOpen] = React.useState(false);
  const [reportSubject, setReportSubject] = React.useState('');
  const [reportMessage, setReportMessage] = React.useState('');
  const [reportStatus, setReportStatus] = React.useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [reportTicketId, setReportTicketId] = React.useState('');
  const [reportView, setReportView] = React.useState<'new' | 'list' | 'detail'>('new');
  const [myTickets, setMyTickets] = React.useState<UserSupportTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = React.useState<UserSupportTicketDetail | null>(null);
  const [selectedTicketId, setSelectedTicketId] = React.useState('');
  const [supportLoading, setSupportLoading] = React.useState(false);
  const [supportFailed, setSupportFailed] = React.useState(false);
  const [replyMessage, setReplyMessage] = React.useState('');
  const [replyFailed, setReplyFailed] = React.useState(false);
  const [replySending, setReplySending] = React.useState(false);
  const { t, i18n } = useTranslation();
  const { isDark, setDark } = useContext(ThemeModeContext) || {};
  const websiteUrl = getConfigValue('APPFLOWY_WEBSITE_URL', 'https://hambaft.ir');
  const websiteOrigin = (() => {
    try {
      return new URL(websiteUrl).origin;
    } catch {
      return 'https://hambaft.ir';
    }
  })();
  const websiteHost = new URL(websiteOrigin).hostname.toLowerCase();
  const usesHambaftWebsite =
    websiteHost !== 'appflowy.com' &&
    !websiteHost.endsWith('.appflowy.com') &&
    websiteHost !== 'appflowy.io' &&
    !websiteHost.endsWith('.appflowy.io');

  const closeReport = () => {
    setReportOpen(false);
    setReportSubject('');
    setReportMessage('');
    setReportStatus('idle');
    setReportTicketId('');
    setReportView('new');
    setMyTickets([]);
    setSelectedTicket(null);
    setSelectedTicketId('');
    setSupportLoading(false);
    setSupportFailed(false);
    setReplyMessage('');
    setReplyFailed(false);
    setReplySending(false);
  };

  const submitBugReport = async () => {
    const token = getTokenParsed();
    if (!token || reportSubject.trim().length < 3 || reportMessage.trim().length < 10 || !defaultConfig.hambaftCoreBaseURL) {
      setReportStatus('failed');
      return;
    }
    setReportStatus('sending');
    try {
      const ticketId = await createBugReport(
        defaultConfig.hambaftCoreBaseURL,
        token.access_token,
        reportSubject,
        reportMessage
      );
      setReportTicketId(ticketId);
      setReportStatus('sent');
    } catch {
      setReportStatus('failed');
    }
  };

  const loadMyTickets = async () => {
    setReportView('list');
    setSelectedTicket(null);
    setSelectedTicketId('');
    setSupportLoading(false);
    setSupportFailed(false);
    setReplyFailed(false);
    const token = getTokenParsed();
    if (!token || !defaultConfig.hambaftCoreBaseURL) {
      setSupportFailed(true);
      return;
    }
    setSupportLoading(true);
    setSupportFailed(false);
    try {
      setMyTickets(await readMySupportTickets(defaultConfig.hambaftCoreBaseURL, token.access_token));
    } catch {
      setSupportFailed(true);
    } finally {
      setSupportLoading(false);
    }
  };

  const openMyTicket = async (ticketId: string) => {
    setReportView('detail');
    setSelectedTicketId(ticketId);
    setSelectedTicket(null);
    setSupportLoading(false);
    setSupportFailed(false);
    setReplyFailed(false);
    const token = getTokenParsed();
    if (!token || !defaultConfig.hambaftCoreBaseURL) {
      setSupportFailed(true);
      return;
    }
    setSupportLoading(true);
    try {
      setSelectedTicket(await readMySupportTicket(defaultConfig.hambaftCoreBaseURL, token.access_token, ticketId));
    } catch {
      setSupportFailed(true);
    } finally {
      setSupportLoading(false);
    }
  };

  const sendSupportReply = async () => {
    const token = getTokenParsed();
    if (!token || !selectedTicket || !defaultConfig.hambaftCoreBaseURL || replyMessage.trim().length < 2) return;
    setReplySending(true);
    setReplyFailed(false);
    try {
      await replyToMySupportTicket(
        defaultConfig.hambaftCoreBaseURL,
        token.access_token,
        selectedTicket.ticket_id,
        replyMessage
      );
    } catch {
      setReplySending(false);
      setReplyFailed(true);
      return;
    }

    const ticketId = selectedTicket.ticket_id;
    setReplyMessage('');
    setSupportLoading(true);
    try {
      const [ticket, tickets] = await Promise.all([
        readMySupportTicket(defaultConfig.hambaftCoreBaseURL, token.access_token, ticketId),
        readMySupportTickets(defaultConfig.hambaftCoreBaseURL, token.access_token),
      ]);
      setSelectedTicket(ticket);
      setMyTickets(tickets);
      setSupportFailed(false);
    } catch {
      setSupportFailed(true);
    } finally {
      setReplySending(false);
      setSupportLoading(false);
    }
  };

  return (
    <Portal>
      <Box className={'fixed bottom-6 right-6'} sx={{ transform: 'translateZ(0px)', flexGrow: 1 }}>
        <Tooltip title={t('questionBubble.help')}>
          <div ref={ref} onClick={() => setOpen(!open)} className={'py-2'}>
            <div
              className={
                'flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-border-primary bg-surface-primary shadow-md hover:bg-surface-primary-hover'
              }
            >
              <SupportIcon className={'h-5 w-5'} />
            </div>
          </div>
        </Tooltip>
        <Popover {...popoverProps} open={open} anchorEl={ref.current} onClose={() => setOpen(false)}>
          <div className={'flex h-fit w-[240px] flex-col gap-1 p-2'}>
            <Button
              color={'inherit'}
              variant={'text'}
              className={'justify-start'}
              startIcon={isDark ? <SunIcon /> : <MoonIcon />}
              onClick={() => setDark?.(!isDark)}
            >
              {isDark ? t('settings.appearance.themeMode.light') : t('settings.appearance.themeMode.dark')}
            </Button>
            <Button
              component={'a'}
              target='_blank'
              href={'https://hambaft.ir/updates'}
              className={'justify-start'}
              color={'inherit'}
              startIcon={<WhatsNewIcon />}
              variant={'text'}
            >
              {t('questionBubble.whatsNew')}
            </Button>
            <Button
              component={'a'}
              href={'https://docs.hambaft.ir/'}
              className={'justify-start'}
              target='_blank'
              color={'inherit'}
              startIcon={<DocumentationIcon />}
              variant={'text'}
            >
              {t('questionBubble.documentation')}
            </Button>
            {usesHambaftWebsite && (
              <>
                <Button
                  component={'a'}
                  target='_blank'
                  rel='noopener noreferrer'
                  href={`${websiteOrigin}/templates`}
                  className={'justify-start'}
                  color={'inherit'}
                  startIcon={<TemplateIcon />}
                  variant={'text'}
                >
                  {t('questionBubble.hambaftTemplates')}
                </Button>
                <Button
                  component={'a'}
                  target='_blank'
                  rel='noopener noreferrer'
                  href={websiteOrigin}
                  className={'justify-start'}
                  color={'inherit'}
                  startIcon={<WebsiteIcon />}
                  variant={'text'}
                >
                  {t('questionBubble.hambaftWebsite')}
                </Button>
              </>
            )}
            <Button
              component={'a'}
              href={'https://hambaft.ir/help/contact'}
              className={'justify-start'}
              target='_blank'
              color={'inherit'}
              startIcon={<SupportIcon />}
              variant={'text'}
            >
              {t('questionBubble.help')}
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                setReportStatus('idle');
                setReportView('new');
                setReportOpen(true);
              }}
              className={'justify-start'}
              color={'inherit'}
              startIcon={<FeedbackIcon />}
              variant={'text'}
            >
              {t('questionBubble.reportBug')}
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                setReportOpen(true);
                void loadMyTickets();
              }}
              className={'justify-start'}
              color={'inherit'}
              startIcon={<SupportIcon />}
              variant={'text'}
            >
              {t('questionBubble.myReports')}
            </Button>
            <Button
              onClick={() => {
                const info = {
                  platform: 'web',
                  url: window.location.href,
                  userAgent: navigator.userAgent,
                };

                void copyTextToClipboard(JSON.stringify(info, null, 2));
                notify.success(t('questionBubble.debug.success'));
              }}
              className={'justify-start'}
              color={'inherit'}
              startIcon={<BugIcon />}
              variant={'text'}
            >
              {t('questionBubble.debug.name')}
            </Button>
            <Button
              component={'a'}
              target='_blank'
              href={'https://docs.hambaft.ir/'}
              className={'justify-start'}
              color={'inherit'}
              startIcon={<FeedbackIcon />}
              variant={'text'}
            >
              {t('questionBubble.feedback')}
            </Button>
          </div>
        </Popover>
      </Box>
      <Dialog dir={i18n.dir()} fullWidth maxWidth='sm' onClose={closeReport} open={reportOpen}>
        <DialogTitle>
          {reportView === 'detail' && selectedTicket
            ? selectedTicket.subject
            : reportView === 'list' ? t('questionBubble.myReportsTitle') : t('questionBubble.reportBugTitle')}
        </DialogTitle>
        <DialogContent>
          {reportView === 'new' ? (
            <div className='flex flex-col gap-3 pt-2'>
              <p className='text-sm text-text-secondary'>{t('questionBubble.reportBugDescription')}</p>
              {!getTokenParsed() && <p role='alert'>{t('questionBubble.reportBugSignIn')}</p>}
              {reportStatus === 'sent' ? (
                <div className='flex flex-col gap-3'>
                  <p role='status'>
                    {t('questionBubble.reportBugSuccess')}{' '}
                    <bdi dir='ltr'>{reportTicketId}</bdi>
                  </p>
                  <Button onClick={() => void loadMyTickets()}>{t('questionBubble.myReports')}</Button>
                </div>
              ) : (
                <>
                  <TextField
                    autoFocus
                    fullWidth
                    label={t('questionBubble.reportBugSubject')}
                    onChange={(event) => setReportSubject(event.target.value)}
                    placeholder={t('questionBubble.reportBugSubjectPlaceholder')}
                    required
                    value={reportSubject}
                  />
                  <TextField
                    fullWidth
                    label={t('questionBubble.reportBugMessage')}
                    minRows={5}
                    multiline
                    onChange={(event) => setReportMessage(event.target.value)}
                    placeholder={t('questionBubble.reportBugMessagePlaceholder')}
                    required
                    value={reportMessage}
                  />
                  {reportStatus === 'failed' && <p role='alert'>{t('questionBubble.reportBugFailed')}</p>}
                </>
              )}
            </div>
          ) : reportView === 'list' ? (
            <div className='flex flex-col gap-2 pt-2'>
              {supportLoading && <p role='status'>{t('questionBubble.myReportsLoading')}</p>}
              {supportFailed && (
                <div className='flex flex-col items-start gap-2'>
                  <p role='alert'>{t('questionBubble.myReportsFailed')}</p>
                  <Button disabled={supportLoading} onClick={() => void loadMyTickets()}>
                    {t('button.tryAgain')}
                  </Button>
                </div>
              )}
              {!supportLoading && !supportFailed && myTickets.length === 0 && <p>{t('questionBubble.myReportsEmpty')}</p>}
              {myTickets.map((ticket) => (
                <Button
                  className='justify-start text-start'
                  fullWidth
                  key={ticket.ticket_id}
                  onClick={() => void openMyTicket(ticket.ticket_id)}
                  variant='text'
                >
                  <span className='flex w-full flex-col items-start gap-1'>
                    <span>{ticket.subject}</span>
                    <span className='text-sm text-text-secondary'>
                      {t(`questionBubble.reportStatus.${ticket.status}`)}
                    </span>
                  </span>
                </Button>
              ))}
            </div>
          ) : (
            <div className='flex flex-col gap-3 pt-2'>
              {supportLoading && <p role='status'>{t('questionBubble.myReportsLoading')}</p>}
              {supportFailed && (
                <div className='flex flex-col items-start gap-2'>
                  <p role='alert'>{t('questionBubble.myReportsFailed')}</p>
                  <Button disabled={supportLoading} onClick={() => void openMyTicket(selectedTicketId)}>
                    {t('button.tryAgain')}
                  </Button>
                </div>
              )}
              {replyFailed && (
                <div className='flex flex-col items-start gap-2'>
                  <p role='alert'>{t('questionBubble.replyFailed')}</p>
                  <Button disabled={replySending} onClick={() => void sendSupportReply()}>
                    {t('button.tryAgain')}
                  </Button>
                </div>
              )}
              {selectedTicket?.messages.map((message) => (
                <div className='rounded-lg border border-border-primary p-3' key={message.message_id}>
                  <p className='mb-2 text-sm text-text-secondary'>
                    {t(message.sender_type === 'admin' ? 'questionBubble.supportTeam' : 'questionBubble.you')}
                  </p>
                  <p className='whitespace-pre-wrap break-words'>{message.body}</p>
                </div>
              ))}
              {selectedTicket && (
                <>
                  <TextField
                    disabled={replySending || supportLoading}
                    fullWidth
                    label={t('questionBubble.replyTitle')}
                    minRows={3}
                    multiline
                    onChange={(event) => {
                      setReplyMessage(event.target.value);
                      setReplyFailed(false);
                    }}
                    placeholder={t('questionBubble.replyPlaceholder')}
                    value={replyMessage}
                  />
                  <Button
                    disabled={replySending || replyMessage.trim().length < 2}
                    onClick={() => void sendSupportReply()}
                    variant='contained'
                  >
                    {replySending ? t('questionBubble.replySending') : t('questionBubble.replySend')}
                  </Button>
                </>
              )}
            </div>
          )}
        </DialogContent>
        <DialogActions>
          {reportView === 'new' ? (
            <Button onClick={closeReport}>{t('button.cancel')}</Button>
          ) : (
            <Button onClick={() => reportView === 'detail' ? void loadMyTickets() : setReportView('new')}>
              {t('questionBubble.back')}
            </Button>
          )}
          {reportView === 'new' && reportStatus !== 'sent' && (
            <Button
              disabled={reportStatus === 'sending' || !getTokenParsed() || reportSubject.trim().length < 3 || reportMessage.trim().length < 10}
              onClick={() => void submitBugReport()}
              variant='contained'
            >
              {reportStatus === 'sending' ? t('questionBubble.reportBugSending') : t('questionBubble.reportBugSubmit')}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Portal>
  );
}
