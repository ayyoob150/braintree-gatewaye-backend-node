import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import dotenv from 'dotenv';
import braintree from 'braintree';

dotenv.config();

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(bodyParser.json());

const gateway = new braintree.BraintreeGateway({
  environment: process.env.BT_ENV === 'production'
    ? braintree.Environment.Production
    : braintree.Environment.Sandbox,
  merchantId: process.env.BT_MERCHANT_ID,
  publicKey: process.env.BT_PUBLIC_KEY,
  privateKey: process.env.BT_PRIVATE_KEY,
});

// 1) Client token endpoint
app.get('/api/braintree/client-token', async (req, res) => {
    // {
    //   // You can pass customerId if vaulting, etc.
    //   // merchantAccountId can also be set here if needed for multi-currency
      
    // }
  try {
    const result = await gateway.clientToken.generate();
    res.json({ clientToken: result.clientToken });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to generate client token' });
  }
});

// 2) Create transaction
app.post('/api/braintree/checkout', async (req, res) => {
  try {
    const {
      paymentMethodNonce,
      amount,            // e.g., "49.99" as a string
      orderId,           // your own order ref
      deviceData,        // from dataCollector
      billing,           // optional address object
      shipping,          // optional address object
      currency = 'USD',  // default to USD for US cards
      threeDSecureRequired = true,
    } = req.body;

    const saleReq = {
      amount,
      paymentMethodNonce,
      orderId,
      deviceData,
    //   merchantAccountId: process.env.BT_USD_MERCHANT_ACCOUNT_ID || undefined, // set this if you have a USD sub-account
      billing,
    //   shipping,
      options: {
        submitForSettlement: true,
        threeDSecure: { required: !!threeDSecureRequired },
      },
    };

    const result = await gateway.transaction.sale(saleReq);

    if (result.success) {
      return res.json({ ok: true, transaction: result.transaction });
    }

    // If 3DS required or other validation failures
    return res.status(400).json({
      ok: false,
      message: result.message,
      errors: result.errors?.deepErrors(),
      transaction: result.transaction,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: 'Checkout failed' });
  }
});

// 3) Webhooks (settlement, disputes, etc.)
app.post('/api/braintree/webhooks', bodyParser.urlencoded({ extended: false }), async (req, res) => {
  try {
    const signature = req.body.bt_signature;
    const payload = req.body.bt_payload;
    const webhook = await gateway.webhookNotification.parse(signature, payload);

    // Handle types like:
    // "transaction_settled", "dispute_opened", "dispute_lost", "dispute_won"
    console.log('Webhook kind:', webhook.kind);
    console.log('Subject:', webhook.subject);

    // TODO: update your DB based on webhook.kind

    res.sendStatus(200);
  } catch (e) {
    console.error(e);
    res.sendStatus(400);
  }
});

app.listen(process.env.PORT || 4000, () => {
  console.log(`Server listening on http://localhost:${process.env.PORT || 4000}`);
});
