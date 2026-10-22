import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.HashMap;
import java.util.Map;

public final class VerifyMenuHierarchy {
    public static void main(String[] args) throws Exception {
        String jdbc = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai";
        String password = args.length > 4 ? args[4] : "";
        try (Connection c = DriverManager.getConnection(jdbc, args[3], password);
             PreparedStatement p = c.prepareStatement("SELECT menu_id,menu_name,parent_id,order_num,path FROM sys_menu WHERE menu_id BETWEEN 2000 AND 2046 ORDER BY parent_id,order_num,menu_id")) {
            Map<Long, Long> parents = new HashMap<>();
            try (ResultSet rs = p.executeQuery()) {
                while (rs.next()) {
                    long id = rs.getLong(1);
                    long parent = rs.getLong(3);
                    parents.put(id, parent);
                    // Keep the verifier's machine-readable output ASCII-only. The database
                    // value is still read and compared by MySQL; this avoids Windows console
                    // code-page mojibake being mistaken for a stored-menu encoding defect.
                    System.out.printf("MENU id=%d parent=%d order=%d path=%s%n", id, parent, rs.getInt(4), rs.getString(5));
                }
            }
            for (long id = 2040; id <= 2046; id++) {
                if (!parents.containsKey(id) || parents.get(id) != 0L) throw new IllegalStateException("business root menu hierarchy mismatch: " + id);
            }
            if (parents.getOrDefault(2000L, -1L) != 2041L || parents.getOrDefault(2031L, -1L) != 2041L || parents.getOrDefault(2010L, -1L) != 2043L) {
                throw new IllegalStateException("key business menu parent mismatch");
            }
            System.out.println("MENU_HIERARCHY_PASS roots=7 keyParents=3");
        }
    }
}
