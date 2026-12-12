# Supabase Configuration

## MSG91 SMS Hook (Phone OTP)

The `sms-hook` Edge Function sends OTP SMS via MSG91 when users sign in with phone.

### Setup

1. **Create `supabase/.env`** from the example:
   ```bash
   cp supabase/.env.example supabase/.env
   ```

2. **Fill in values** in `supabase/.env`:
   - `MSG91_AUTH_KEY` - Your MSG91 API key from [msg91.com](https://msg91.com) (Settings > API Keys)
   - `MSG91_SENDER` - DLT-approved sender ID (default: SMSIND)
   - `MSG91_TEMPLATE_ID` - OTP template id from Dashboard → OTP → Templates (not the Widget ID)
   - `SEND_SMS_HOOK_SECRET` - Required. From Supabase Dashboard: Auth > Hooks > Send SMS hook > Generate secret

3. **Configure Send SMS Hook** in Supabase Dashboard:
   - Go to Authentication > Hooks
   - Add "Send SMS hook"
   - Hook type: HTTPS
   - Endpoint: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/sms-hook`
   - Enable and save the generated secret to `SEND_SMS_HOOK_SECRET`
   - The hook rejects requests when this secret is missing or the signature is invalid.

4. **Enable Phone auth** in Supabase Dashboard:
   - Authentication > Providers > Phone > Enable
   - Do NOT configure Twilio/MessageBird (the hook handles SMS)

### Deploy

The `sms-hook` function is deployed. Set secrets in Supabase Dashboard, via CLI, or from the repo root:

```bash
# After: npx supabase login
yarn env:sync
```

(Uses `supabase/.env` for Edge Function secrets; see `scripts/sync-deployment-env.mjs`.)

Manual CLI:

```bash
# Set secrets (replace with your values from supabase/.env)
npx supabase secrets set MSG91_AUTH_KEY="your_msg91_key" --project-ref pdfgxanvedbsslgrtoas
npx supabase secrets set MSG91_SENDER="SMSIND" --project-ref pdfgxanvedbsslgrtoas
npx supabase secrets set SEND_SMS_HOOK_SECRET="your_hook_secret" --project-ref pdfgxanvedbsslgrtoas
```

**Send SMS Hook endpoint:** `https://pdfgxanvedbsslgrtoas.supabase.co/functions/v1/sms-hook`

### Troubleshooting 500 from hook

If `/auth/v1/otp` returns `unexpected_failure` / "Unexpected status code returned from hook: 500":

1. **Check Edge Function logs** in Supabase Dashboard → Edge Functions → sms-hook → Logs. The MSG91 error will be logged.
2. **Verify MSG91 credentials:**
   - `MSG91_AUTH_KEY` – valid API key from msg91.com (Settings > API Keys)
   - `MSG91_SENDER` – DLT-approved 6-character sender ID (India)
3. **Common MSG91 errors:** 207 = invalid auth key, 203 = invalid sender (DLT), 301 = insufficient balance, 306 = route unavailable.
4. **OTP widget `IPBlocked` (code 408):** MSG91 API Security rejected the request IP. Whitelist your machine's public IP in MSG91 → Settings → API Security, or disable IP restriction for dev. The browser widget cannot work for all users if only server IPs are whitelisted—use domain security for production widgets.
4. **Secrets:** Ensure all three secrets are set in Supabase (Dashboard → Project Settings → Edge Functions → Secrets).

### API success but SMS not received (India DLT)

If the hook returns 200 and MSG91 API returns success, but the user does not receive the SMS:

1. **Check MSG91 delivery reports:** MSG91 Dashboard → SMS → Delivery Reports / Failed Logs. Use the `request_id` from Edge Function logs to find the record.
2. **DLT template:** The default message is "Your verification code is ##OTP##." – ensure this exact template is approved on the DLT portal and mapped in MSG91.
3. **Sender ID:** `MSG91_SENDER` must be your DLT-approved sender, linked to your DLT Entity (PE). "SMSIND" is a default; use your own if you have a different DLT registration.
4. **PE–TM chain:** Verify your DLT Entity (PE) and Template (TM) are correctly linked in the MSG91 panel.

### Local development

```bash
npx supabase functions serve sms-hook --env-file ./supabase/.env
```
