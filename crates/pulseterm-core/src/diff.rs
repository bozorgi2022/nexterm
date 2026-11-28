//! Line diff (Myers O((N+M)·D)) with common prefix/suffix trimming — fast for
//! configuration files, which usually differ in only a few lines.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffKind {
    Same,
    Added,
    Removed,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: DiffKind,
    pub text: String,
    /// 1-based line number in the old / new text.
    pub old_no: Option<usize>,
    pub new_no: Option<usize>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiffStats {
    pub added: usize,
    pub removed: usize,
}

pub fn stats(d: &[DiffLine]) -> DiffStats {
    d.iter().fold(DiffStats::default(), |mut s, l| {
        match l.kind {
            DiffKind::Added => s.added += 1,
            DiffKind::Removed => s.removed += 1,
            DiffKind::Same => {}
        }
        s
    })
}

pub fn diff_text(old: &str, new: &str) -> Vec<DiffLine> {
    let a: Vec<&str> = old.lines().collect();
    let b: Vec<&str> = new.lines().collect();
    diff_lines(&a, &b)
}

pub fn diff_lines(a: &[&str], b: &[&str]) -> Vec<DiffLine> {
    let prefix = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    let suffix = a[prefix..].iter().rev().zip(b[prefix..].iter().rev()).take_while(|(x, y)| x == y).count();
    let (ma, mb) = (&a[prefix..a.len() - suffix], &b[prefix..b.len() - suffix]);

    let mut out: Vec<DiffLine> = Vec::with_capacity(a.len().max(b.len()) + 8);
    for (i, l) in a[..prefix].iter().enumerate() {
        out.push(DiffLine { kind: DiffKind::Same, text: (*l).into(), old_no: Some(i + 1), new_no: Some(i + 1) });
    }
    for mut d in myers(ma, mb) {
        d.old_no = d.old_no.map(|n| n + prefix);
        d.new_no = d.new_no.map(|n| n + prefix);
        out.push(d);
    }
    let (oa, ob) = (a.len() - suffix, b.len() - suffix);
    for i in 0..suffix {
        out.push(DiffLine { kind: DiffKind::Same, text: a[oa + i].into(), old_no: Some(oa + i + 1), new_no: Some(ob + i + 1) });
    }
    out
}

fn myers(a: &[&str], b: &[&str]) -> Vec<DiffLine> {
    let (n, m) = (a.len() as isize, b.len() as isize);
    let max = (n + m) as usize;
    if max == 0 {
        return vec![];
    }
    let off = max as isize + 1;
    let mut v = vec![0isize; 2 * max + 3];
    let mut trace: Vec<Vec<isize>> = Vec::new();
    'outer: for d in 0..=max as isize {
        trace.push(v.clone());
        let mut k = -d;
        while k <= d {
            let i = (k + off) as usize;
            let mut x = if k == -d || (k != d && v[i - 1] < v[i + 1]) { v[i + 1] } else { v[i - 1] + 1 };
            let mut y = x - k;
            while x < n && y < m && a[x as usize] == b[y as usize] {
                x += 1;
                y += 1;
            }
            v[i] = x;
            if x >= n && y >= m {
                break 'outer;
            }
            k += 2;
        }
    }

    let mut out = Vec::new();
    let (mut x, mut y) = (n, m);
    for d in (0..trace.len() as isize).rev() {
        let v = &trace[d as usize];
        let k = x - y;
        let prev_k = if k == -d || (k != d && v[(k - 1 + off) as usize] < v[(k + 1 + off) as usize]) { k + 1 } else { k - 1 };
        let prev_x = v[(prev_k + off) as usize];
        let prev_y = prev_x - prev_k;
        while x > prev_x && y > prev_y {
            out.push(DiffLine { kind: DiffKind::Same, text: a[(x - 1) as usize].into(), old_no: Some(x as usize), new_no: Some(y as usize) });
            x -= 1;
            y -= 1;
        }
        if d > 0 {
            if x == prev_x {
                out.push(DiffLine { kind: DiffKind::Added, text: b[(y - 1) as usize].into(), old_no: None, new_no: Some(y as usize) });
            } else {
                out.push(DiffLine { kind: DiffKind::Removed, text: a[(x - 1) as usize].into(), old_no: Some(x as usize), new_no: None });
            }
        }
        x = prev_x;
        y = prev_y;
    }
    out.reverse();
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn render(d: &[DiffLine]) -> String {
        d.iter()
            .map(|l| match l.kind {
                DiffKind::Same => format!(" {}", l.text),
                DiffKind::Added => format!("+{}", l.text),
                DiffKind::Removed => format!("-{}", l.text),
            })
            .collect::<Vec<_>>()
            .join("\n")
    }

    /// Applying the diff must reproduce both inputs.
    fn check(old: &str, new: &str) -> Vec<DiffLine> {
        let d = diff_text(old, new);
        let o: Vec<&str> = d.iter().filter(|l| l.kind != DiffKind::Added).map(|l| l.text.as_str()).collect();
        let n: Vec<&str> = d.iter().filter(|l| l.kind != DiffKind::Removed).map(|l| l.text.as_str()).collect();
        assert_eq!(o, old.lines().collect::<Vec<_>>());
        assert_eq!(n, new.lines().collect::<Vec<_>>());
        d
    }

    #[test]
    fn config_change() {
        let old = "hostname sw1\ninterface Gi1/0/1\n description old\n switchport access vlan 10\n!\nend";
        let new = "hostname sw1\ninterface Gi1/0/1\n description uplink\n switchport access vlan 10\n shutdown\n!\nend";
        let d = check(old, new);
        assert_eq!(
            render(&d),
            " hostname sw1\n interface Gi1/0/1\n- description old\n+ description uplink\n  switchport access vlan 10\n+ shutdown\n !\n end"
        );
        assert_eq!(stats(&d), DiffStats { added: 2, removed: 1 });
        let removed = d.iter().find(|l| l.kind == DiffKind::Removed).unwrap();
        assert_eq!((removed.old_no, removed.new_no), (Some(3), None));
        let shut = d.iter().find(|l| l.text == " shutdown").unwrap();
        assert_eq!(shut.new_no, Some(5));
    }

    #[test]
    fn edge_cases() {
        assert!(check("", "").is_empty());
        assert_eq!(stats(&check("", "a\nb")), DiffStats { added: 2, removed: 0 });
        assert_eq!(stats(&check("a\nb", "")), DiffStats { added: 0, removed: 2 });
        assert_eq!(stats(&check("a\nb\nc", "a\nb\nc")), DiffStats::default());
        check("a\nb\nc\nd\ne", "e\nd\nc\nb\na");
        check("x\na\nx\nb\nx", "a\nx\nx\nb");
    }

    #[test]
    fn large_mostly_identical_is_fast() {
        let old: String = (0..20_000).map(|i| format!("line {i}\n")).collect();
        let new = old.replace("line 10000\n", "line 10000 changed\n");
        let t = std::time::Instant::now();
        let d = check(&old, &new);
        assert_eq!(stats(&d), DiffStats { added: 1, removed: 1 });
        assert!(t.elapsed().as_secs() < 2);
    }
}
