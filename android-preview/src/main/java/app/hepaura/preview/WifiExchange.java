package app.hepaura.preview;

import java.io.Closeable;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** A single local exchange of WebRTC descriptions. All jobs stay on the data channel. */
final class WifiExchange implements Closeable {
    interface Listener { void send(String event, String value); }
    private final Listener listener;
    private final InetAddress local;
    private final ArrayBlockingQueue<String> replies = new ArrayBlockingQueue<>(1);
    private final SecureRandom random = new SecureRandom();
    private final byte[] key = new byte[16];
    private volatile ServerSocket server;
    private volatile Socket client;
    private volatile boolean closed;

    WifiExchange(InetAddress local, Listener listener) {
        this.local = local;
        this.listener = listener;
    }

    private static void checkAddress(InetAddress ip) throws IOException {
        if (!(ip instanceof Inet4Address) || !ip.isSiteLocalAddress()) throw new IOException();
    }

    // The private invite contains the customer's Wi-Fi endpoint and a fresh 128-bit key.
    private void host(String offer) throws Exception {
        random.nextBytes(key);
        try (ServerSocket pending = new ServerSocket()) {
            server = pending;
            if (closed) return;
            pending.bind(new InetSocketAddress(local, 0), 1);
            pending.setSoTimeout(180000);
            byte[] token = ByteBuffer.allocate(22).put(local.getAddress())
                .putShort((short)pending.getLocalPort()).put(key).array();
            listener.send("invite", Base64.getUrlEncoder().withoutPadding().encodeToString(token));
            try (Socket peer = pending.accept()) {
                client = peer;
                if (closed) return;
                checkAddress(peer.getInetAddress());
                peer.setSoTimeout(20000);
                write(peer, offer, (byte)1);
                listener.send("answer", description(peer, (byte)2));
            }
        }
    }

    private void join(String code) throws Exception {
        if (!code.matches("[A-Za-z0-9_-]{30}")) throw new IOException();
        ByteBuffer token = ByteBuffer.wrap(Base64.getUrlDecoder().decode(code));
        byte[] addr = new byte[4];
        token.get(addr);
        InetAddress remote = InetAddress.getByAddress(addr);
        checkAddress(remote);
        int port = Short.toUnsignedInt(token.getShort());
        if (port < 1024) throw new IOException();
        token.get(key);
        try (Socket peer = new Socket()) {
            client = peer;
            if (closed) return;
            peer.bind(new InetSocketAddress(local, 0));
            peer.connect(new InetSocketAddress(remote, port), 7000);
            peer.setSoTimeout(10000);
            listener.send("offer", description(peer, (byte)1));
            String reply = replies.poll(15, TimeUnit.SECONDS);
            if (!closed && reply != null) write(peer, reply, (byte)2);
            else throw new IOException();
        }
    }

    // WebView may advertise a .local host name that the other phone cannot resolve.
    // Use the peer address of this authenticated Wi-Fi exchange for that candidate.
    private String description(Socket peer, byte direction) throws Exception {
        String encoded = read(peer, direction);
        String sdp = new String(Base64.getDecoder().decode(encoded), StandardCharsets.US_ASCII);
        String resolved = sdp.replaceAll("(?im)^(a=candidate:\\S+ \\d+ udp \\d+ )[a-z0-9-]+\\.local(?= \\d+ typ host)", "$1" + peer.getInetAddress().getHostAddress());
        return Base64.getEncoder().encodeToString(resolved.getBytes(StandardCharsets.US_ASCII));
    }

    private Cipher cipher(int mode, byte direction, byte[] iv) throws Exception {
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        aes.updateAAD(new byte[]{direction});
        return aes;
    }

    private void write(Socket peer, String text, byte direction) throws Exception {
        if (text.isEmpty() || text.length() > 24000) throw new IOException();
        byte[] iv = new byte[12];
        random.nextBytes(iv);
        byte[] data = cipher(Cipher.ENCRYPT_MODE, direction, iv)
            .doFinal(text.getBytes(StandardCharsets.US_ASCII));
        DataOutputStream stream = new DataOutputStream(peer.getOutputStream());
        stream.write(iv);
        stream.writeInt(data.length);
        stream.write(data);
        stream.flush();
    }

    private String read(Socket peer, byte direction) throws Exception {
        byte[] iv = new byte[12];
        DataInputStream stream = new DataInputStream(peer.getInputStream());
        stream.readFully(iv);
        int size = stream.readInt();
        if (size < 17 || size > 24016) throw new IOException();
        byte[] data = new byte[size];
        stream.readFully(data);
        return new String(cipher(Cipher.DECRYPT_MODE, direction, iv).doFinal(data), StandardCharsets.US_ASCII);
    }

    void start(boolean customer, String data) {
        new Thread(() -> {
            try {
                checkAddress(local);
                if (customer) host(data); else join(data);
            } catch (Exception e) {
                if (!closed) listener.send("error", "");
            } finally {
                close();
            }
        }, "HelpAuraPair").start();
    }

    void reply(String answer) { replies.offer(answer); }

    @Override public void close() {
        closed = true;
        replies.offer("");
        try { if (server != null) server.close(); } catch (IOException ignored) {}
        try { if (client != null) client.close(); } catch (IOException ignored) {}
    }
}
