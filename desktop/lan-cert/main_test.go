package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"strings"
	"testing"
	"time"
)

func TestOnlyPrivateIPv4(t *testing.T) {
	for _, args := range [][]string{
		nil, {"10.0.0.1", "10.0.0.2"}, {""}, {"localhost"}, {"10.0.0.1:443"},
		{"127.0.0.1"}, {"169.254.1.1"}, {"172.15.1.1"}, {"172.32.1.1"},
		{"192.169.0.1"}, {"8.8.8.8"}, {"::ffff:10.0.0.1"}, {"fd00::1"},
	} {
		if b, err := issue(args); err == nil || b != (bundle{}) {
			t.Errorf("unexpected certificate for %v", args)
		}
	}
}

func TestServerIdentity(t *testing.T) {
	for _, ip := range []string{"10.1.2.3", "172.16.1.2", "172.31.255.1", "192.168.10.1"} {
		b, err := issue([]string{ip})
		if err != nil {
			t.Fatal(err)
		}
		block, rest := pem.Decode([]byte(b.CA))
		if block == nil || block.Type != "CERTIFICATE" || len(rest) != 0 {
			t.Fatal("expected just the public root")
		}
		ca, err := x509.ParseCertificate(block.Bytes)
		if err != nil {
			t.Fatal(err)
		}
		if !ca.IsCA || !ca.MaxPathLenZero || !strings.HasPrefix(ca.Subject.CommonName, "Escape Hunt Local ") || ca.CheckSignatureFrom(ca) != nil {
			t.Fatal("invalid root")
		}
		pair, err := tls.X509KeyPair([]byte(b.Cert), []byte(b.Key))
		if err != nil {
			t.Fatal(err)
		}
		leaf, err := x509.ParseCertificate(pair.Certificate[0])
		if err != nil {
			t.Fatal(err)
		}
		key, rest := pem.Decode([]byte(b.Key))
		if key == nil || key.Type != "PRIVATE KEY" || len(rest) != 0 {
			t.Fatal("expected only the PKCS#8 server key")
		}
		if leaf.IsCA || len(leaf.IPAddresses) != 1 || len(leaf.DNSNames) != 0 ||
			len(leaf.ExtKeyUsage) != 1 || leaf.ExtKeyUsage[0] != x509.ExtKeyUsageServerAuth ||
			leaf.PublicKey.(*ecdsa.PublicKey).Equal(ca.PublicKey) {
			t.Fatal("invalid leaf identity")
		}
		for _, c := range []*x509.Certificate{ca, leaf} {
			if c.PublicKey.(*ecdsa.PublicKey).Curve != elliptic.P256() || c.SignatureAlgorithm != x509.ECDSAWithSHA256 {
				t.Fatal("wrong certificate algorithm")
			}
		}
		roots := x509.NewCertPool()
		roots.AddCert(ca)
		opts := x509.VerifyOptions{Roots: roots, DNSName: ip}
		if _, err := leaf.Verify(opts); err != nil {
			t.Fatal(err)
		}
		opts.DNSName = "192.168.55.55"
		if _, err := leaf.Verify(opts); err == nil {
			t.Fatal("unexpected verification for a different host")
		}
		opts.DNSName = ip
		opts.CurrentTime = time.Now().Add(31 * 24 * time.Hour)
		if _, err := leaf.Verify(opts); err == nil {
			t.Fatal("certificate valid beyond 30 days")
		}
	}
}
