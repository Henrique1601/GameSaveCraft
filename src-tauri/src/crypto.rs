use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use pbkdf2::pbkdf2_hmac;
use rand::RngCore;
use sha2::Sha256;

pub const MAGIC_HEADER: &[u8; 8] = b"GSCENC1\0";
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const PBKDF2_ROUNDS: u32 = 100_000;

pub fn is_encrypted_bytes(data: &[u8]) -> bool {
    data.len() > MAGIC_HEADER.len() + SALT_LEN + NONCE_LEN && &data[..8] == MAGIC_HEADER
}

fn derive_key(password: &str, salt: &[u8]) -> [u8; 32] {
    let mut key = [0u8; 32];
    pbkdf2_hmac::<Sha256>(password.as_bytes(), salt, PBKDF2_ROUNDS, &mut key);
    key
}

pub fn encrypt_bytes(plain: &[u8], password: &str) -> Result<Vec<u8>, String> {
    if password.is_empty() {
        return Err("Master password cannot be empty".to_string());
    }
    let mut salt = [0u8; SALT_LEN];
    let mut nonce_bytes = [0u8; NONCE_LEN];
    rand::thread_rng().fill_bytes(&mut salt);
    rand::thread_rng().fill_bytes(&mut nonce_bytes);

    let key = derive_key(password, &salt);
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| format!("Cipher init failed: {e}"))?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, plain)
        .map_err(|e| format!("AES-256-GCM encryption failed: {e}"))?;

    let mut out = Vec::with_capacity(8 + SALT_LEN + NONCE_LEN + ciphertext.len());
    out.extend_from_slice(MAGIC_HEADER);
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

pub fn decrypt_bytes(data: &[u8], password: &str) -> Result<Vec<u8>, String> {
    if !is_encrypted_bytes(data) {
        return Ok(data.to_vec());
    }
    if password.is_empty() {
        return Err("Master password required to unlock encrypted snapshot".to_string());
    }
    let salt = &data[8..8 + SALT_LEN];
    let nonce_bytes = &data[8 + SALT_LEN..8 + SALT_LEN + NONCE_LEN];
    let ciphertext = &data[8 + SALT_LEN + NONCE_LEN..];

    let key = derive_key(password, salt);
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| format!("Cipher init failed: {e}"))?;
    let nonce = Nonce::from_slice(nonce_bytes);
    cipher
        .decrypt(nonce, ciphertext)
        .map_err(|_| "Wrong master password or corrupted encrypted snapshot".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aes_gcm_encrypt_decrypt_roundtrip_and_wrong_password() {
        let payload = b"super-secret-elden-ring-save-data";
        let encrypted = encrypt_bytes(payload, "correct-horse-battery").unwrap();
        assert!(is_encrypted_bytes(&encrypted));
        assert_ne!(encrypted.as_slice(), payload);

        let decrypted = decrypt_bytes(&encrypted, "correct-horse-battery").unwrap();
        assert_eq!(decrypted.as_slice(), payload);

        let wrong = decrypt_bytes(&encrypted, "wrong-password");
        assert!(wrong.is_err());
    }
}
