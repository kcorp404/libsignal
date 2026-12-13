// SPDX-License-Identifier: AGPL-3.0-only
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use futures_util::FutureExt;
use libsignal_protocol::*;
use rand::{Rng, TryRngCore};
use serde_json::{Value, json};
use std::time::{Duration, UNIX_EPOCH};
use wasm_bindgen::prelude::*;

type Fallible<T> = Result<T, Box<dyn std::error::Error>>;
fn enc(bytes: impl AsRef<[u8]>) -> String {
    B64.encode(bytes)
}
fn dec(v: &Value) -> Fallible<Vec<u8>> {
    Ok(B64.decode(v.as_str().ok_or("missing key")?)?)
}
fn number(v: &Value) -> Fallible<u32> {
    Ok(v.as_u64().ok_or("bad number")?.try_into()?)
}

fn generate(ms: u64) -> Fallible<Value> {
    let mut rng = rand::rngs::OsRng.unwrap_err();
    let id = IdentityKeyPair::generate(&mut rng);
    let reg: u32 = rng.random_range(1..16384);
    let key = KeyPair::generate(&mut rng);
    let pq = kem::KeyPair::generate(kem::KeyType::Kyber1024, &mut rng);
    let sig = id
        .private_key()
        .calculate_signature(&key.public_key.serialize(), &mut rng)?;
    let pqsig = id
        .private_key()
        .calculate_signature(&pq.public_key.serialize(), &mut rng)?;
    let time = Timestamp::from_epoch_millis(ms);
    let signed = SignedPreKeyRecord::new(1.into(), time, &key, &sig);
    let kyber = KyberPreKeyRecord::new(1.into(), time, &pq, &pqsig);
    Ok(
        json!({"bundle":{"reg":reg,"id":enc(id.identity_key().serialize()),"key":enc(key.public_key.serialize()),"sig":enc(sig),"pq":enc(pq.public_key.serialize()),"pqsig":enc(pqsig)},
 "keys":{"reg":reg,"pair":enc(id.serialize()),"signed":enc(signed.serialize()?),"kyber":enc(kyber.serialize()?)}}),
    )
}

async fn process(v: Value, ms: u64) -> Fallible<Value> {
    let mut rng = rand::rngs::OsRng.unwrap_err();
    let k = &v["keys"];
    let b = &v["bundle"];
    let id = IdentityKeyPair::try_from(dec(&k["pair"])?.as_slice())?;
    let dev = DeviceId::new(1).expect("valid device");
    let local = ProtocolAddress::new(v["me"].as_str().ok_or("name")?.into(), dev);
    let remote = ProtocolAddress::new(v["peer"].as_str().ok_or("peer")?.into(), dev);
    let mut s = InMemSignalProtocolStore::new(id, number(&k["reg"])?)?;
    let identity = IdentityKey::decode(&dec(&b["id"])?)?;
    s.save_identity(&remote, &identity).await?;
    let now = UNIX_EPOCH + Duration::from_millis(ms);
    if !v["session"].is_null() {
        let rec = SessionRecord::deserialize(&dec(&v["session"])?)?;
        s.store_session(&remote, &rec).await?;
    }
    let mut result = if let Some(body) = v["body"].as_str() {
        if v["session"].is_null() {
            let bundle = PreKeyBundle::new(
                number(&b["reg"])?,
                dev,
                None,
                1.into(),
                PublicKey::deserialize(&dec(&b["key"])?)?,
                dec(&b["sig"])?,
                1.into(),
                kem::PublicKey::deserialize(&dec(&b["pq"])?)?,
                dec(&b["pqsig"])?,
                identity,
            )?;
            initiate_session(
                &remote,
                &local,
                &mut s.session_store,
                &mut s.identity_store,
                &bundle,
                now,
                &mut rng,
            )
            .await?;
        }
        let msg = message_encrypt(
            body.as_bytes(),
            &remote,
            &local,
            &mut s.session_store,
            &mut s.identity_store,
            now,
            &mut rng,
        )
        .await?;
        json!({"kind":msg.message_type() as u8,"cipher":enc(msg.serialize())})
    } else {
        let bytes = dec(&v["cipher"])?;
        let msg = match number(&v["kind"])? {
            2 => CiphertextMessage::SignalMessage(SignalMessage::try_from(bytes.as_slice())?),
            3 => CiphertextMessage::PreKeySignalMessage(PreKeySignalMessage::try_from(
                bytes.as_slice(),
            )?),
            _ => return Err("unknown envelope".into()),
        };
        s.save_signed_pre_key(
            1.into(),
            &SignedPreKeyRecord::deserialize(&dec(&k["signed"])?)?,
        )
        .await?;
        s.save_kyber_pre_key(
            1.into(),
            &KyberPreKeyRecord::deserialize(&dec(&k["kyber"])?)?,
        )
        .await?;
        let bytes = message_decrypt(
            &msg,
            &remote,
            &local,
            &mut s.session_store,
            &mut s.identity_store,
            &mut s.pre_key_store,
            &s.signed_pre_key_store,
            &mut s.kyber_pre_key_store,
            &mut rng,
        )
        .await?;
        json!({"body":String::from_utf8(bytes)?})
    };
    result["session"] = json!(enc(s
        .load_session(&remote)
        .await?
        .ok_or("session")?
        .serialize()?));
    Ok(result)
}

// In-memory protocol stores never perform I/O. JS supplies the clock on wasm32.
#[wasm_bindgen]
pub fn protocol(input: &str, time: f64) -> Result<String, JsValue> {
    let ms = time as u64;
    let value = if input == "generate" {
        generate(ms)
    } else {
        let data = serde_json::from_str(input).map_err(|_| JsValue::from_str("Invalid payload"))?;
        process(data, ms)
            .now_or_never()
            .ok_or_else(|| JsValue::from_str("Unexpected I/O"))?
    };
    value
        .map(|v| v.to_string())
        .map_err(|_| JsValue::from_str("Protocol operation failed"))
}
