//! Usage (from contracts/): cargo run --manifest-path tools/idl-gen/Cargo.toml
//!
//! Writes target/idl/hack_odds.json, target/types/hack_odds.ts and
//! ../frontend/lib/solana/idl/hack-odds.json. Mirrors `anchor idl build`
//! (anchor-cli 0.32.1 uses the same IdlBuilder and the same camelCase step).

use std::{fs, path::PathBuf};

use anchor_lang_idl::{build::IdlBuilder, types::Idl};
use heck::{CamelCase, MixedCase};
use regex::Regex;

fn looks_like_pubkey(s: &str) -> bool {
    (32..=44).contains(&s.len())
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() && !"0OIl".contains(c))
}

/// Same transformation as anchor-cli's `idl_ts`.
fn idl_ts(idl: &Idl) -> String {
    let idl_name = &idl.metadata.name;
    let type_name = idl_name.to_camel_case();
    let json = serde_json::to_string(idl).unwrap();
    let camel = Regex::new(r#""\w+":"([\w\d]+)""#)
        .unwrap()
        .captures_iter(&json)
        .fold(json.clone(), |acc, cur| {
            let name = cur.get(1).unwrap().as_str();
            if looks_like_pubkey(name) {
                return acc;
            }
            acc.replace(
                &format!(r#""{name}""#),
                &format!(r#""{}""#, name.to_mixed_case()),
            )
        });
    let pretty =
        serde_json::to_string_pretty(&serde_json::from_str::<Idl>(&camel).unwrap()).unwrap();
    format!(
        r#"/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/{idl_name}.json`.
 */
export type {type_name} = {pretty};
"#
    )
}

fn main() {
    let contracts = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let idl = IdlBuilder::new()
        .program_path(contracts.join("programs/hack_odds"))
        .resolution(true)
        .skip_lint(false)
        .no_docs(false)
        .build()
        .expect("IDL build failed");
    let json = serde_json::to_string_pretty(&idl).unwrap();

    let idl_dir = contracts.join("target/idl");
    let types_dir = contracts.join("target/types");
    fs::create_dir_all(&idl_dir).unwrap();
    fs::create_dir_all(&types_dir).unwrap();
    fs::write(idl_dir.join("hack_odds.json"), &json).unwrap();
    fs::write(types_dir.join("hack_odds.ts"), idl_ts(&idl)).unwrap();
    let frontend = contracts.join("../frontend/lib/solana/idl/hack-odds.json");
    fs::write(&frontend, format!("{json}\n")).unwrap();
    println!(
        "wrote target/idl/hack_odds.json, target/types/hack_odds.ts, {}",
        frontend.display()
    );
}
