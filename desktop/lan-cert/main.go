// Command lan-cert issues a single LAN server certificate. Only the public
// root and the server's identity leave this process, via the launcher's pipe.
package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"net"
	"net/netip"
	"os"
	"time"
)

type bundle struct {
	CA   string `json:"ca"`
	Cert string `json:"cert"`
	Key  string `json:"key"`
}

func encode(kind string, der []byte) string {
	return string(pem.EncodeToMemory(&pem.Block{Type: kind, Bytes: der}))
}

func issue(args []string) (bundle, error) {
	if len(args) != 1 {
		return bundle{}, errors.New("请提供一个局域网 IPv4 地址")
	}
	ip, err := netip.ParseAddr(args[0])
	if err != nil || !ip.Is4() || !ip.IsPrivate() {
		return bundle{}, errors.New("仅支持 RFC 1918 私有 IPv4 地址")
	}

	rootKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return bundle{}, err
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return bundle{}, err
	}
	var serial [32]byte
	if _, err := rand.Read(serial[:]); err != nil {
		return bundle{}, err
	}
	serial[0] |= 1
	serial[16] |= 1
	now := time.Now().UTC()
	root := &x509.Certificate{
		SerialNumber:          new(big.Int).SetBytes(serial[:16]),
		Subject:               pkix.Name{CommonName: fmt.Sprintf("Escape Hunt Local %X", serial[12:16])},
		NotBefore:             now.Add(-5 * time.Minute),
		NotAfter:              now.Add(30 * 24 * time.Hour),
		SignatureAlgorithm:    x509.ECDSAWithSHA256,
		BasicConstraintsValid: true,
		IsCA:                  true,
		MaxPathLenZero:        true,
		KeyUsage:              x509.KeyUsageCertSign,
	}
	ca, err := x509.CreateCertificate(rand.Reader, root, root, &rootKey.PublicKey, rootKey)
	if err != nil {
		return bundle{}, err
	}
	root, err = x509.ParseCertificate(ca)
	if err != nil {
		return bundle{}, err
	}
	leaf := &x509.Certificate{
		SerialNumber:          new(big.Int).SetBytes(serial[16:]),
		Subject:               pkix.Name{CommonName: ip.String()},
		NotBefore:             root.NotBefore,
		NotAfter:              root.NotAfter,
		SignatureAlgorithm:    x509.ECDSAWithSHA256,
		BasicConstraintsValid: true,
		KeyUsage:              x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		IPAddresses:           []net.IP{ip.AsSlice()},
	}
	cert, err := x509.CreateCertificate(rand.Reader, leaf, root, &key.PublicKey, rootKey)
	if err != nil {
		return bundle{}, err
	}
	pkcs8, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return bundle{}, err
	}
	return bundle{encode("CERTIFICATE", ca), encode("CERTIFICATE", cert), encode("PRIVATE KEY", pkcs8)}, nil
}

func main() {
	b, err := issue(os.Args[1:])
	if err == nil {
		err = json.NewEncoder(os.Stdout).Encode(b)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
